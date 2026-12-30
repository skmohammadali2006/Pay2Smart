/* BetaPay analytics loader.
   Keep third-party scripts external so the site can enforce a strict script CSP. */
(function (window, document) {
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }

  gtag("js", new Date());
  gtag("config", "G-DLDYC79XZD");

  var ga = document.createElement("script");
  ga.async = true;
  ga.src = "https://www.googletagmanager.com/gtag/js?id=G-DLDYC79XZD";
  document.head.appendChild(ga);

  window.dataLayer.push({
    "gtm.start": new Date().getTime(),
    event: "gtm.js"
  });

  var gtm = document.createElement("script");
  gtm.async = true;
  gtm.src = "https://www.googletagmanager.com/gtm.js?id=GTM-NJGRXL9Q";
  document.head.appendChild(gtm);
})(window, document);
