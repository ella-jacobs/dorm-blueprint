/**
 * file-warning.js — explains the empty page you get when index.html is
 * opened straight from disk.
 *
 * Role: browsers refuse to load ES modules from file:// URLs, so opening
 * index.html by double-click (or from an unzipped download) shows the
 * header and an empty sheet with no hint why. This is a classic, non-module
 * script, which file:// pages still run. It un-hides the #fileWarning note
 * in index.html when the page is a file:// URL and does nothing over
 * http(s). Loaded with `defer`, so the note already exists when it runs.
 */

if (window.location.protocol === "file:") {
  const note = document.getElementById("fileWarning");
  if (note) note.hidden = false;
}
