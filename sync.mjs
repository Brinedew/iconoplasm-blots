#!/usr/bin/env node
// Keeps this repository a copy of every Iconoplasm gene icon in two variants:
//   - blot/{LETTER}/{SYMBOL}.webp      labeled icon (768x1024, symbol + name painted on)
//   - portrait/{LETTER}/{SYMBOL}.webp  clean unlabeled portrait (existing CDN medium.webp, ~398x512)
//
// So chatbots and code that can reach GitHub but not iconoplasm.brinedew.bio
// (such as Claude.ai's sandbox) can pull labeled icons for diagrams or clean
// unlabeled portraits for 2D-to-3D, games, and compositing.
//
// One run reads Iconoplasm's catalogue (one file from its CDN), compares each
// gene's blot fingerprint and portrait sha256 against index.json, downloads
// only the files that changed, and commits them one first letter at a time
// (GitHub refuses a push over 2 GB). Nothing here re-encodes or downscales:
// it copies the exact immutable WebP bytes already served by img.brinedew.bio.
//
//   node sync.mjs                    # copy every changed blot/portrait, commit, push
//   node sync.mjs --dry-run          # count the changes, write nothing
//   node sync.mjs --symbols KRAS,TP53 --no-push
//
// Runs hourly in .github/workflows/sync.yml. Needs git 2.34+ and Node 20+.
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import process from "node:process"
import { pathToFileURL } from "node:url"

const CDN = "https://img.brinedew.bio"
const CATALOG_URL = `${CDN}/catalog/v3/index.json`
// The site's own blot identity (fingerprint and storage key). Loading it from
// the site's public repository keeps one definition: when the site redraws
// every blot under a new renderer revision, this copy follows.
const BLOT_MODULE_URL =
  "https://raw.githubusercontent.com/Brinedew/brinedew-site/main/workers/lib/iconoplasm-blot.js"
const USER_AGENT = "iconoplasm-icons-mirror (+https://github.com/Brinedew/iconoplasm-icons)"
const INDEX_PATH = "index.json"
const CONCURRENCY = 16
// GitHub's on-disk limit for a repository. Every changed file adds its old
// version to history, so once one more full copy would cross the limit, the
// run replaces history with a single snapshot of the current files.
const GITHUB_REPOSITORY_LIMIT_BYTES = 10 * 1024 ** 3
// GitHub's own rule: 60 days without activity disables the schedule.
const KEEPALIVE_DAYS = 45

function parseArgs(argv) {
  const options = { dryRun: false, push: true, symbols: null }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--dry-run") options.dryRun = true
    else if (arg === "--no-push") options.push = false
    else if (arg === "--symbols")
      options.symbols = new Set(
        String(argv[++index] || "")
          .split(",")
          .map((symbol) => symbol.trim().toUpperCase())
          .filter(Boolean),
      )
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return options
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function fetchWithRetries(url, { allow404 = false } = {}) {
  let lastError = null
  for (const delay of [0, 2000, 8000, 20000]) {
    if (delay) await sleep(delay)
    try {
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } })
      if (allow404 && response.status === 404) return null
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`${url}: ${lastError?.message || lastError}`)
}

async function loadBlotModule() {
  const source = await (await fetchWithRetries(BLOT_MODULE_URL)).text()
  const file = path.join(os.tmpdir(), `iconoplasm-blot-${process.pid}.mjs`)
  writeFileSync(file, source)
  return import(pathToFileURL(file).href)
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim()
}

function readIndex() {
  if (!existsSync(INDEX_PATH)) return { genes: {} }
  const index = JSON.parse(readFileSync(INDEX_PATH, "utf8"))
  return index && typeof index.genes === "object" ? index : { genes: {} }
}

function writeIndex(index, blot) {
  const genes = Object.fromEntries(
    Object.entries(index.genes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  )
  const document = {
    schema: 2,
    source: "https://iconoplasm.brinedew.bio",
    license: "CC0-1.0",
    renderer: blot.ICONOPLASM_BLOT_RENDERER_REVISION,
    width: blot.ICONOPLASM_BLOT_WIDTH,
    height: blot.ICONOPLASM_BLOT_HEIGHT,
    path_pattern: "blot/{FIRST LETTER}/{SYMBOL}.webp",
    portrait_pattern: "portrait/{FIRST LETTER}/{SYMBOL}.webp",
    portrait_tier: "medium",
    portrait_full_url_pattern: `${CDN}/portraits/v1/{SHA2}/{PORTRAIT_SHA256}/full.webp`,
    count: Object.keys(genes).length,
    genes,
  }
  // One gene per line keeps each sync's diff to the genes that changed.
  const lines = Object.entries(genes).map(
    ([symbol, entry]) => `    ${JSON.stringify(symbol)}: ${JSON.stringify(entry)}`,
  )
  const head = JSON.stringify({ ...document, genes: undefined }, null, 2).replace(/\n}$/, "")
  writeFileSync(INDEX_PATH, `${head},\n  "genes": {\n${lines.join(",\n")}\n  }\n}\n`)
}

// Every gene in the catalogue, with the CDN addresses of both its labeled blot
// and its clean unlabeled portrait (existing medium.webp tier, ~398x512).
function wantedGenes(catalog, blot, onlySymbols) {
  const wanted = new Map()
  let unaddressable = 0
  for (const row of catalog.genes) {
    const [symbol, name, portraitSha256] = row
    if (!portraitSha256) continue
    if (onlySymbols && !onlySymbols.has(String(symbol).toUpperCase())) continue
    const fingerprint = blot.iconoplasmBlotFingerprint({
      symbol,
      full_name: name,
      portrait: { status: "published", asset_sha256: portraitSha256 },
    })
    const key = blot.iconoplasmBlotObjectKey(symbol, fingerprint)
    if (!key) {
      unaddressable += 1
      continue
    }
    // A key exists only for a valid symbol, which the site keeps upper-case.
    const canonical = String(symbol).trim().toUpperCase()
    const sha = String(portraitSha256).trim().toLowerCase()
    wanted.set(canonical, {
      symbol: canonical,
      name,
      fingerprint,
      blotUrl: `${CDN}/${key}`,
      blotPath: `blot/${canonical[0]}/${canonical}.webp`,
      portraitSha256: sha,
      portraitUrl: `${CDN}/portraits/v1/${sha.slice(0, 2)}/${sha}/medium.webp`,
      portraitPath: `portrait/${canonical[0]}/${canonical}.webp`,
    })
  }
  return { wanted, unaddressable }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++
        results[index] = await worker(items[index])
      }
    }),
  )
  return results
}

async function squashIfNearLimit(index) {
  const repository = process.env.GITHUB_REPOSITORY
  const token = process.env.GITHUB_TOKEN
  if (!repository || !token) return
  const response = await fetch(`https://api.github.com/repos/${repository}`, {
    headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
  })
  if (!response.ok) return console.warn(`Repository size unreadable: HTTP ${response.status}`)
  const sizeBytes = (await response.json()).size * 1024
  const fullCopyBytes = Object.values(index.genes).reduce(
    (sum, entry) => sum + (entry.bytes || 0) + (entry.portrait_bytes || 0),
    0,
  )
  console.log(
    `Repository ${(sizeBytes / 1024 ** 3).toFixed(2)} GB; one full copy ${(fullCopyBytes / 1024 ** 3).toFixed(2)} GB`,
  )
  if (sizeBytes + fullCopyBytes < GITHUB_REPOSITORY_LIMIT_BYTES) return
  // The server already holds every object of this tree, so the new root
  // commit is the only thing pushed.
  const snapshot = git(
    "commit-tree",
    "HEAD^{tree}",
    "-m",
    "Snapshot of the current icons (older versions dropped to stay under GitHub's 10 GB)",
  )
  git("push", "--force", "origin", `${snapshot}:refs/heads/main`)
  console.log(`History replaced by snapshot ${snapshot.slice(0, 12)}`)
}

// GitHub turns off a public repository's scheduled workflows after 60 days
// without activity, and a quiet catalogue commits nothing. An empty commit
// every 45 quiet days keeps the hourly sync running.
function keepScheduleAlive() {
  const lastCommitSeconds = Number(git("log", "-1", "--format=%ct"))
  if (Date.now() / 1000 - lastCommitSeconds < KEEPALIVE_DAYS * 86400) return
  git("commit", "--quiet", "--allow-empty", "-m", `No icon changed in ${KEEPALIVE_DAYS} days`)
  git("push", "--quiet", "origin", "HEAD:refs/heads/main")
  console.log("Pushed an empty commit so GitHub keeps the hourly schedule on")
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const blot = await loadBlotModule()
  const catalog = await (await fetchWithRetries(CATALOG_URL)).json()
  if (catalog?.schema !== 3 || !Array.isArray(catalog.genes)) {
    throw new Error("catalog/v3/index.json is not schema 3")
  }
  const index = readIndex()
  const { wanted, unaddressable } = wantedGenes(catalog, blot, options.symbols)

  const work = []
  let blotsTodo = 0
  let portraitsTodo = 0
  for (const entry of wanted.values()) {
    const cur = index.genes[entry.symbol]
    const needBlot = cur?.fingerprint !== entry.fingerprint
    const needPortrait = cur?.portrait_sha256 !== entry.portraitSha256
    if (needBlot || needPortrait) {
      if (needBlot) blotsTodo += 1
      if (needPortrait) portraitsTodo += 1
      work.push({ entry, needBlot, needPortrait })
    }
  }

  // A gene the catalogue no longer has (HGNC renamed or withdrew it) leaves.
  const removed = options.symbols
    ? []
    : Object.keys(index.genes).filter((symbol) => !wanted.has(symbol))
  console.log(
    `Catalogue ${catalog.genes.length} genes; mirror ${Object.keys(index.genes).length}; ` +
      `${blotsTodo} blots + ${portraitsTodo} portraits to copy, ${removed.length} to remove` +
      (unaddressable ? `, ${unaddressable} without a valid address` : ""),
  )
  if (options.dryRun) return

  const letters = [
    ...new Set([...work.map((w) => w.entry.symbol[0]), ...removed.map((s) => s[0])]),
  ].sort()
  let copiedBlots = 0
  let copiedPortraits = 0
  let notDrawnYet = 0
  const failures = []

  for (const letter of letters) {
    const batch = work.filter((w) => w.entry.symbol[0] === letter)
    const gone = removed.filter((symbol) => symbol[0] === letter)
    const addedFiles = []
    let letterBlots = 0
    let letterPortraits = 0

    await mapLimit(batch, CONCURRENCY, async ({ entry, needBlot, needPortrait }) => {
      const existing = index.genes[entry.symbol] || {
        name: entry.name,
        path: entry.blotPath,
      }
      const next = { ...existing, name: entry.name }
      let changedAny = false

      if (needBlot) {
        try {
          const response = await fetchWithRetries(entry.blotUrl, { allow404: true })
          // The drawer paints a new blot minutes after the catalogue names it;
          // the old file stays until the next run finds the new one.
          if (!response) {
            notDrawnYet += 1
          } else {
            const bytes = new Uint8Array(await response.arrayBuffer())
            const size = blot.webpDimensions(bytes)
            if (
              size?.width !== blot.ICONOPLASM_BLOT_WIDTH ||
              size?.height !== blot.ICONOPLASM_BLOT_HEIGHT
            ) {
              throw new Error(
                `blot not a ${blot.ICONOPLASM_BLOT_WIDTH}x${blot.ICONOPLASM_BLOT_HEIGHT} WebP`,
              )
            }
            mkdirSync(path.dirname(entry.blotPath), { recursive: true })
            writeFileSync(entry.blotPath, bytes)
            next.path = entry.blotPath
            next.fingerprint = entry.fingerprint
            next.bytes = bytes.length
            addedFiles.push(entry.blotPath)
            letterBlots += 1
            changedAny = true
          }
        } catch (error) {
          failures.push(`${entry.symbol} (blot): ${error.message}`)
        }
      }

      if (needPortrait) {
        try {
          const response = await fetchWithRetries(entry.portraitUrl, { allow404: true })
          if (!response) {
            notDrawnYet += 1
          } else {
            const bytes = new Uint8Array(await response.arrayBuffer())
            const size = blot.webpDimensions(bytes)
            if (!size || size.width < 128 || size.height < 128) {
              throw new Error("portrait is not a valid WebP")
            }
            mkdirSync(path.dirname(entry.portraitPath), { recursive: true })
            writeFileSync(entry.portraitPath, bytes)
            next.portrait_path = entry.portraitPath
            next.portrait_sha256 = entry.portraitSha256
            next.portrait_bytes = bytes.length
            addedFiles.push(entry.portraitPath)
            letterPortraits += 1
            changedAny = true
          }
        } catch (error) {
          failures.push(`${entry.symbol} (portrait): ${error.message}`)
        }
      }

      if (changedAny) {
        index.genes[entry.symbol] = next
      }
    })

    for (const symbol of gone) {
      const files = [index.genes[symbol]?.path, index.genes[symbol]?.portrait_path].filter(Boolean)
      delete index.genes[symbol]
      for (const file of files) {
        git("rm", "--sparse", "--cached", "--quiet", "--ignore-unmatch", "--", file)
        rmSync(file, { force: true })
      }
    }

    if (!addedFiles.length && !gone.length) continue
    writeIndex(index, blot)
    // Blot and portrait folders sit outside the workflow's sparse checkout;
    // --sparse adds them anyway without downloading the rest of the tree.
    for (let at = 0; at < addedFiles.length; at += 500) {
      git("add", "--sparse", "--", ...addedFiles.slice(at, at + 500))
    }
    git("add", "--", INDEX_PATH)
    const parts = []
    if (letterBlots) parts.push(`${letterBlots} blot${letterBlots === 1 ? "" : "s"}`)
    if (letterPortraits) parts.push(`${letterPortraits} portrait${letterPortraits === 1 ? "" : "s"}`)
    if (gone.length) parts.push(`${gone.length} removed`)
    git("commit", "--quiet", "-m", `${letter}: ${parts.join(", ")}`)
    if (options.push) git("push", "--quiet", "origin", "HEAD:refs/heads/main")
    // Clean up local sparse files after commit so the runner disk stays tiny.
    for (const file of addedFiles) {
      rmSync(file, { force: true })
    }
    copiedBlots += letterBlots
    copiedPortraits += letterPortraits
    console.log(`${letter}: ${parts.join(", ")}`)
  }
  console.log(
    `Done: ${copiedBlots} blots + ${copiedPortraits} portraits copied, ${removed.length} removed, ${notDrawnYet} not drawn yet`,
  )
  if (options.push) await squashIfNearLimit(index)
  if (options.push) keepScheduleAlive()
  if (failures.length) {
    console.error(`${failures.length} failed:\n${failures.slice(0, 50).join("\n")}`)
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
