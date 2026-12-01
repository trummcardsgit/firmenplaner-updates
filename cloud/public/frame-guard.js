(() => {
  "use strict";

  const root = document.documentElement;
  let topLevel = false;
  try {
    topLevel = window.self === window.top;
  } catch {}

  if (topLevel) {
    // Paint a neutral startup screen instead of the previous/default theme.
    root.setAttribute("data-startup-pending", "");
    root.removeAttribute("hidden");
    return;
  }

  root.inert = true;
  root.setAttribute("aria-hidden", "true");
  root.style.setProperty("display", "none", "important");
  window.stop();
})();
