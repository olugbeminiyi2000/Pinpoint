/* global localStorage, document */
try {
  var chosen = localStorage.getItem("pinpoint:theme");
  if (chosen === "light" || chosen === "dark") document.documentElement.setAttribute("data-theme", chosen);
  var colours = JSON.parse(localStorage.getItem("pinpoint:accent") || "null");
  if (colours && typeof colours === "object") {
    for (var name in colours) {
      if (/^(accent(-[a-z]+)?|page|panel|field|raised|sunken|shimmer|line(-soft|-strong)?|scroll-thumb(-hover)?|ink|soft|faint)$/.test(name) && typeof colours[name] === "string") document.documentElement.style.setProperty("--" + name, colours[name]);
    }
  }
} catch {
}
