(function () {
  var IOS_URL = "https://apps.apple.com/co/app/vozual/id6809208001";
  var ANDROID_URL = "https://play.google.com/store/apps/details?id=com.androsja.vozual";

  var ua = navigator.userAgent || "";
  var isIOS = /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);

  var statusEl = document.getElementById("download-status");
  var targetUrl = null;

  if (isIOS) {
    targetUrl = IOS_URL;
    if (statusEl) {
      statusEl.textContent = "Detectamos iOS. Abriendo App Store…";
    }
  } else if (isAndroid) {
    targetUrl = ANDROID_URL;
    if (statusEl) {
      statusEl.textContent = "Detectamos Android. Abriendo Google Play…";
    }
  } else if (statusEl) {
    statusEl.textContent = "Elige tu tienda para descargar VOZUAL:";
  }

  if (targetUrl) {
    window.setTimeout(function () {
      window.location.replace(targetUrl);
    }, 150);
  }
})();
