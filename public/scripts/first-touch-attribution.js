(() => {
  try {
    const params = new URLSearchParams(window.location.search);
    const limited = (value, max) => typeof value === "string"
      ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max).trim() || null
      : null;
    let referrer = null;
    try {
      const parsed = new URL(document.referrer);
      if (["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        referrer = `${parsed.origin}${parsed.pathname}`.slice(0, 500);
      }
    } catch {
      // Referrer can be empty or malformed; it is optional measurement metadata.
    }
    window.__trinityFirstTouchCandidate = {
      utmSource: limited(params.get("utm_source"), 100),
      utmMedium: limited(params.get("utm_medium"), 100),
      utmCampaign: limited(params.get("utm_campaign"), 150),
      utmContent: limited(params.get("utm_content"), 150),
      utmTerm: limited(params.get("utm_term"), 150),
      landingPage: limited(window.location.pathname, 500),
      referrer,
      capturedAt: Date.now(),
    };
  } catch {
    window.__trinityFirstTouchCandidate = null;
  }
})();
