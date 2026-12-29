// The person's appearance kept in this browser (D-159, D-180), set before the page draws, so a dark
// page never shows light for a moment and their colour shows from the start. With none chosen, the
// computer's own choice is followed by the CSS alone. Kept in step with src/lib/appearance.ts; the
// server's copy replaces it once the inbox has asked who is signed in.
/* global localStorage, document */
try {
  var chosen = localStorage.getItem("pinpoint:theme");
  if (chosen === "light" || chosen === "dark") document.documentElement.setAttribute("data-theme", chosen);
  var colours = JSON.parse(localStorage.getItem("pinpoint:accent") || "null");
  if (colours && typeof colours === "object") {
    for (var name in colours) {
      // The main colour's variables, and with the page in the colour too (D-183) the page's own.
      if (/^(accent(-[a-z]+)?|page|panel|field|raised|sunken|shimmer|line(-soft|-strong)?|scroll-thumb(-hover)?|ink|soft|faint)$/.test(name) && typeof colours[name] === "string") document.documentElement.style.setProperty("--" + name, colours[name]);
    }
  }
} catch {
  // Storage switched off, or a copy that cannot be read: the computer's choice and Pinpoint's blue.
}
