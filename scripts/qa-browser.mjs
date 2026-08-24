import puppeteer from "puppeteer-core";

const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const results = [];

function ok(name, pass, detail = "") {
  results.push({ name, pass, detail });
  if (!pass) console.error("FAIL", name, detail);
  else console.log("PASS", name, detail);
}

async function text(page, sel) {
  return page.$eval(sel, (el) => (el.textContent || "").replace(/\s+/g, " ").trim());
}

async function clickJs(page, sel) {
  await page.waitForSelector(sel, { visible: true });
  await page.$eval(sel, (el) => {
    if (el instanceof HTMLElement) el.click();
  });
}

async function overflowX(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ["--no-first-run", "--no-default-browser-check"],
});

try {
  const page = await browser.newPage();
  page.on("pageerror", (err) => console.error("PAGEERROR", err.message));
  await page.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle2", timeout: 30000 });
  await page.waitForSelector('[data-testid="crt-channel"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-channel"]')?.textContent || "").includes("CH 1"),
  );
  ok("start CH1", (await text(page, '[data-testid="crt-channel"]')).includes("CH 1"), await text(page, '[data-testid="crt-channel"]'));
  ok("identity ORIGINAL", (await text(page, '[data-testid="crt-identity"]')).includes("THE ORIGINAL"), await text(page, '[data-testid="crt-identity"]'));
  const homeBody = await page.evaluate(() => document.body.innerText);
  ok("CH1 NO SIGNAL at start", /NO SIGNAL/.test(homeBody));
  ok(
    "showcase manufacturer on casing",
    (await text(page, '[data-testid="tv-badge-name"]')).includes("COACHFRAME"),
    await text(page, '[data-testid="tv-badge"]'),
  );

  await clickJs(page, '[data-testid="tune-prev"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-identity"]')?.textContent || "").includes("NICE"),
  );
  ok("wrap 1 to 69", (await text(page, '[data-testid="crt-identity"]')).includes("NICE"));
  await clickJs(page, '[data-testid="tune-next"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-identity"]')?.textContent || "").includes("THE ORIGINAL"),
  );
  ok("wrap 69 to 1", (await text(page, '[data-testid="crt-channel"]')).includes("CH 1"));

  await clickJs(page, '[data-testid="dial-2"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-channel"]')?.textContent || "").includes("CH 2"),
  );
  ok("click CH2", (await text(page, '[data-testid="crt-channel"]')).includes("CH 2"));

  await clickJs(page, '[data-testid="dial-42"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-identity"]')?.textContent || "").includes("THE ANSWER"),
  );
  const id42 = await text(page, '[data-testid="crt-identity"]');
  ok("CH42 THE ANSWER", id42.includes("THE ANSWER"), id42);
  ok("CH42 advertiser", (await text(page, '[data-testid="crt-advertiser"]')).includes("SPARROWLAUNCH"));
  ok("CH42 tagline", /Salesforce/i.test(await text(page, '[data-testid="crt-tagline"]')));
  ok("CH42 website", (await text(page, '[data-testid="crt-website"]')).includes("sparrowlaunch.com"));
  ok("CH42 x", (await text(page, '[data-testid="crt-x"]')).includes("SparrowLaunch"));
  ok("CH42 on air", (await text(page, '[data-testid="crt-on-air"]')).includes("ON AIR"));
  ok("CH42 value", (await text(page, '[data-testid="crt-value"]')).includes("$25"));
  ok("CH42 logo", Boolean(await page.$('[data-testid="crt-logo"], [data-testid="crt-logo-fallback"]')));
  ok(
    "CH42 DECLARE WAR",
    (await text(page, '[data-testid="claim-cta"]')).includes("DECLARE WAR"),
    await text(page, '[data-testid="claim-cta"]'),
  );
  ok(
    "TV manufacturer is CoachFrame",
    (await text(page, '[data-testid="tv-badge-name"]')).includes("COACHFRAME") &&
      (await text(page, '[data-testid="tv-badge-meta"]')).includes("4/69"),
    await text(page, '[data-testid="tv-badge"]'),
  );
  const websiteHref = await page.$eval('[data-testid="crt-website"]', (el) => el.getAttribute("href"));
  const xHref = await page.$eval('[data-testid="crt-x"]', (el) => el.getAttribute("href"));
  ok("website uses redirect", websiteHref === "/go/42", websiteHref ?? "");
  ok("x uses redirect", xHref === "/x/42", xHref ?? "");

  await clickJs(page, '[data-testid="dial-1"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-identity"]')?.textContent || "").includes("THE ORIGINAL"),
  );
  const ch1Body = await page.evaluate(() => document.body.innerText);
  ok("CH1 NO SIGNAL", /NO SIGNAL/.test(ch1Body));
  ok(
    "badge unchanged on CH1",
    (await text(page, '[data-testid="tv-badge-name"]')).includes("COACHFRAME"),
  );

  await clickJs(page, '[data-testid="dial-42"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-advertiser"]')?.textContent || "").includes("SPARROWLAUNCH"),
  );
  if (await page.$('[data-testid="qa-leader-shift"]')) {
    await clickJs(page, '[data-testid="qa-leader-shift"]');
    await page.waitForFunction(() =>
      (document.querySelector('[data-testid="tv-badge-name"]')?.textContent || "").includes("RIVET"),
    );
    ok("leader shift updates manufacturer", (await text(page, '[data-testid="tv-badge-name"]')).includes("RIVET"));
    ok(
      "CH42 still SparrowLaunch after leader shift",
      (await text(page, '[data-testid="crt-advertiser"]')).includes("SPARROWLAUNCH"),
    );
  } else {
    ok("leader shift control present", false, "missing qa-leader-shift");
  }

  await clickJs(page, '[data-testid="tune-next"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-channel"]')?.textContent || "").includes("CH 43") &&
    Boolean(document.querySelector('[data-testid="crt-identity"]')),
  );
  ok("CH+", (await text(page, '[data-testid="crt-channel"]')).includes("CH 43"));

  await clickJs(page, '[data-testid="tune-prev"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-channel"]')?.textContent || "").includes("CH 42"),
  );
  ok("CH-", (await text(page, '[data-testid="crt-channel"]')).includes("CH 42"));

  await clickJs(page, '[data-testid="dial-69"]');
  await page.waitForFunction(() =>
    (document.querySelector('[data-testid="crt-identity"]')?.textContent || "").includes("NICE"),
  );
  ok("CH69 NICE", (await text(page, '[data-testid="crt-identity"]')).includes("NICE"));
  ok("CH69 claim CTA $5", (await text(page, '[data-testid="claim-cta"]')).includes("$5"));

  await clickJs(page, '[data-testid="claim-cta"]');
  await page.waitForSelector('[data-testid="claim-sheet"]');
  ok("claim sheet opens", (await text(page, '[data-testid="claim-title"]')).includes("CLAIM CH69"));
  ok("claim price $5", (await text(page, '[data-testid="claim-price"]')).includes("$5"));
  ok("submit unavailable", (await text(page, '[data-testid="claim-submit"]')).includes("STRIPE NOT CONFIGURED"));

  await page.type('input[name="name"]', "ACME");
  await page.type('input[name="tagline"]', "AI tools for builders.");
  await page.type('input[name="websiteUrl"]', "https://acme.example");
  await page.type('input[name="xHandle"]', "@acme");
  await clickJs(page, 'input[name="terms"]');
  await clickJs(page, '[data-testid="claim-submit"]');
  await page.waitForSelector('[data-testid="claim-error"]');
  ok("stripe missing is explicit", (await text(page, '[data-testid="claim-error"]')).includes("STRIPE NOT CONFIGURED"));

  const ox390 = await overflowX(page);
  ok("no horizontal scroll 390", ox390 <= 1, String(ox390));

  await page.goto("http://localhost:3000/channel/42", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="crt-channel"]');
  ok("deep link /channel/42", (await text(page, '[data-testid="crt-channel"]')).includes("CH 42"));

  for (const width of [375, 430, 1280, 1440, 1920]) {
    await page.setViewport({ width, height: width < 800 ? 812 : 900, deviceScaleFactor: 1 });
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="crt-channel"]');
    const ox = await overflowX(page);
    ok(`layout ${width}px no h-scroll`, ox <= 2, String(ox));
  }

  const failed = results.filter((r) => !r.pass);
  console.log(JSON.stringify({ passed: results.filter((r) => r.pass).length, failed: failed.length, failures: failed }, null, 2));
  if (failed.length) process.exit(1);
} finally {
  await browser.close();
}
