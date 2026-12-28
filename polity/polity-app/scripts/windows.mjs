/** No more browser windows than this at once: whoever runs the checks has other programs open. */
const MAX = 6

/** Gives each job its turn: at most six run side by side, and the others follow in the order in which they came. */
export function sixAtOnce() {
  let running = 0
  const waiting = []
  const next = () => {
    if (running >= MAX || !waiting.length) return
    running++
    const { job, done, failed } = waiting.shift()
    job()
      .then(done, failed)
      .finally(() => {
        running--
        next()
      })
  }
  return (job) =>
    new Promise((done, failed) => {
      waiting.push({ job, done, failed })
      next()
    })
}

/**
 * Presses a button that saves a file, and gives back the file's name and text. The text is taken from the page itself:
 * Windows may look at a file that Chrome has saved for a whole minute before it lets it go.
 */
export async function savedFile(page, button) {
  await page.evaluate(() => {
    const make = URL.createObjectURL
    URL.createObjectURL = (blob) => {
      window.savedFile = blob
      URL.createObjectURL = make
      return make.call(URL, blob)
    }
  })
  const wait = page.waitForEvent('download')
  await button.click()
  const download = await wait
  const text = await page.evaluate(() => window.savedFile.text())
  await download.cancel()
  return { name: download.suggestedFilename(), text }
}
