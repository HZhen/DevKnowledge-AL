export interface BrowserProbeResult {
  ok: boolean
  browserInstalled: boolean
  detail?: string
  error?: string
  hint?: string
}

/**
 * Playwright Chromium 探测：检测缺失浏览器、启动、打开空白页并退出。
 * 浏览器二进制独立安装，不与应用预加载接触知识库目录。
 */
export async function probeBrowser(): Promise<BrowserProbeResult> {
  let browser: import('playwright').Browser | null = null
  try {
    const { chromium } = await import('playwright')
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage()
    await page.goto('about:blank')
    const value = await page.evaluate(() => 1 + 1)
    await browser.close()
    browser = null
    return { ok: true, browserInstalled: true, detail: `about:blank 求值 1+1=${value}` }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const browserInstalled = !/executable doesn't exist|playwright install|failed to launch/i.test(message)
    return {
      ok: false,
      browserInstalled,
      error: message,
      hint: browserInstalled
        ? undefined
        : '未检测到 Chromium，请先运行 npx playwright install chromium'
    }
  } finally {
    if (browser) await browser.close().catch(() => undefined)
  }
}
