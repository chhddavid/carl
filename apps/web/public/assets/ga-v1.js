// Hosted Google Analytics: the standard gtag.js setup, with the measurement ID from the tag.
// Loaded as a file so the Content Security Policy needs no inline script.
(function () {
  var id = document.currentScript && document.currentScript.getAttribute("data-id");
  if (!id) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id);
})();
