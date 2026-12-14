/**
 * Keeps the Render service awake. In https://script.google.com: new project, paste this,
 * set URL, then run `setup` once (and allow the permissions it asks for).
 */
const URL = 'https://social-scraper-api.onrender.com/ping'; // your Render address + /ping

function ping() {
  const res = UrlFetchApp.fetch(URL, { muteHttpExceptions: true });
  console.log(res.getResponseCode() + ' ' + res.getContentText());
}

/** Runs ping() every 10 minutes (Render sleeps after 15 without traffic). */
function setup() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('ping').timeBased().everyMinutes(10).create();
  ping();
}
