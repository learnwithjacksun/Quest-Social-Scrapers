import net from "node:net";

/**
 * Node gives each address only 250ms to connect before moving on. On a slow or
 * mobile network every attempt can be cut off that way, so a reachable service
 * (email, database, platform files) looks down. Allow each attempt longer.
 */
net.setDefaultAutoSelectFamilyAttemptTimeout(2500);
