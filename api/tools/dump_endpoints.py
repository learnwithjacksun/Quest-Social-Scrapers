"""Dump one scraper's endpoints (path + query params) as JSON on stdout.

    python tools/dump_endpoints.py scrapers/tiktok

Run once per scraper, each in its own process: every scraper ships top-level
modules with the same names (config, routes, schema_fields, scraper_utils),
so two of them can never share an interpreter. tools/gen_manifest.py drives it.

Scrapers that validate with marshmallow schemas (routes.ENDPOINTS holds
(path, SchemaCls, fn) triples, or (path, SchemaCls, fn, paginated)) are
introspected field by field. Scrapers that
read the query by hand (routes.ENDPOINTS holds (path, lambda) pairs) are parsed
from the source of routes.py instead.
"""
import ast
import inspect
import json
import os
import re
import sys

from marshmallow import fields, validate
from marshmallow.utils import missing


def _jsonable(value):
    try:
        json.dumps(value)
        return value
    except TypeError:
        return None


def field_spec(name, field):
    """An OpenAPI-ish description of one marshmallow field."""
    sf = sys.modules["schema_fields"]
    spec = {"name": field.data_key or name, "required": bool(field.required), "type": "string"}

    if isinstance(field, (sf.Flag,)):
        spec["type"] = "boolean"
    elif isinstance(field, fields.Integer):
        spec["type"] = "integer"
    elif isinstance(field, fields.Float):
        spec["type"] = "number"

    choices = getattr(field, "choices", None)
    if isinstance(field, sf.ChoiceField) and choices:
        spec["enum"] = list(choices)
    if isinstance(field, sf.CommaListField):
        spec["format"] = "comma-separated list"
        if getattr(field, "allowed", None):
            spec["items_enum"] = sorted(str(a).lower() for a in field.allowed)
    if isinstance(field, sf.CountryCodeField):
        spec["format"] = "ISO 3166-1 alpha-2 country code"
    if isinstance(field, sf.LanguageCodeField):
        spec["format"] = "ISO 639-1 language code"
    if isinstance(field, (sf.DateField,)):
        spec["format"] = "date (YYYY-MM-DD)"

    for v in field.validators:
        if isinstance(v, validate.Range):
            if v.min is not None:
                spec["minimum"] = v.min
            if v.max is not None:
                spec["maximum"] = v.max
        elif isinstance(v, validate.OneOf) and "enum" not in spec:
            spec["enum"] = [str(c) for c in v.choices]

    default = field.load_default
    if default is not missing and default is not None and not callable(default):
        default = _jsonable(default)
        if default is not None:
            spec["default"] = default

    desc = (field.metadata or {}).get("description")
    if desc:
        spec["description"] = desc
    return spec


def from_schemas(endpoints):
    out = []
    for path, schema_cls, fn, *_ in endpoints:
        schema = schema_cls()
        params = [field_spec(name, f) for name, f in schema.fields.items() if not f.dump_only]
        out.append({"path": path, "summary": _summary(fn), "params": params})
    return out


# ---- hand-read query (instagram) --------------------------------------------------------

_HELPER_PARAMS = {"user()": "user", "post()": "post"}


def from_source(routes_src, endpoints, module):
    """Parse ENDPOINTS = [("/path", lambda: ...), ...] for required("x"), q("x"),
    choice("x", allowed, default) and the user()/post() shorthands."""
    tree = ast.parse(routes_src)
    table = None
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) == "ENDPOINTS" for t in node.targets):
            table = node.value
    if table is None:
        raise SystemExit("routes.ENDPOINTS not found")

    out = []
    for (path, fn), elt in zip(endpoints, table.elts):
        params = {}
        for call in ast.walk(elt.elts[1]):
            if not isinstance(call, ast.Call):
                continue
            fname = getattr(call.func, "id", None)
            if fname in ("user", "post") and not call.args:
                params.setdefault(fname, {"name": fname, "required": True, "type": "string"})
            elif fname in ("required", "q", "choice") and call.args and isinstance(call.args[0], ast.Constant):
                name = call.args[0].value
                spec = {"name": name, "required": fname == "required", "type": "string"}
                if fname == "choice":
                    allowed = call.args[1]
                    if isinstance(allowed, ast.List):
                        spec["enum"] = [e.value for e in allowed.elts]
                    elif isinstance(allowed, ast.Name) and hasattr(module, allowed.id):
                        spec["enum"] = [str(x) for x in getattr(module, allowed.id)]
                    if len(call.args) > 2 and isinstance(call.args[2], ast.Constant):
                        spec["default"] = call.args[2].value
                params.setdefault(name, spec)
        out.append({"path": path, "summary": "", "params": list(params.values())})
    return out


def _summary(fn):
    doc = inspect.getdoc(fn) or ""
    first = doc.strip().split("\n\n")[0].replace("\n", " ").strip()
    return re.sub(r"\s+", " ", first)[:300]


def main():
    root = os.path.abspath(sys.argv[1])
    os.chdir(root)
    sys.path.insert(0, root)
    import routes  # noqa: E402  (mounts on bottle's default app; no network)

    endpoints = routes.ENDPOINTS
    # (path, SchemaCls, fn) or (path, SchemaCls, fn, paginated); else (path, lambda)
    if endpoints and len(endpoints[0]) >= 3 and isinstance(endpoints[0][1], type):
        result = from_schemas(endpoints)
    else:
        with open(os.path.join(root, "routes.py"), encoding="utf-8") as f:
            result = from_source(f.read(), endpoints, routes)
    json.dump(result, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
