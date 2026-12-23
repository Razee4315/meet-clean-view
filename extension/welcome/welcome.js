// The guide: opens once after installing, and from "How it works" in the menu.
document.getElementById("open-meet").addEventListener("click", () => {
  location.href = "https://meet.google.com/";
});

// Show the shortcut as it is set in Chrome: it can be changed, and Chrome leaves it empty when
// another extension already uses the same keys.
chrome.commands.getAll().then((all) => {
  const { shortcut = "" } = all.find((c) => c.name === "toggle-clean-view") || {};
  const keys = shortcut.includes("+") ? shortcut.split("+") : [...shortcut]; // on a Mac: "⌥⇧H"
  const row = document.getElementById("shortcut");
  if (keys.length) row.querySelector("dt").replaceChildren(...keys.map((key) => Object.assign(document.createElement("kbd"), { textContent: key })));
  else row.hidden = true;
}, () => {});
