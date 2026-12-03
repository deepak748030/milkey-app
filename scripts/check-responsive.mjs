#!/usr/bin/env node
/**
 * Responsive guard for the admin dashboard.
 *
 * Cheap static checks that catch the usual ways a screen breaks on a 320px
 * phone before it reaches review. Run with `npm run check:responsive`.
 * No dependencies, no build required.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const ADMIN_DIRS = ['src/pages', 'src/components']
const failures = []
const checks = []

function walk(dir) {
  const entries = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) entries.push(...walk(full))
    else if (full.endsWith('.tsx')) entries.push(full)
  }
  return entries
}

const files = ADMIN_DIRS.flatMap((dir) => walk(join(ROOT, dir)))
const relative = (file) => file.replace(`${ROOT}/`, '')
const lineOf = (source, index) => source.slice(0, index).split('\n').length

// 1. Wide data tables must live inside their own horizontal scroll container.
let tableMissingWrapper = 0
for (const file of files) {
  if (file.endsWith('TableSkeleton.tsx')) continue
  const source = readFileSync(file, 'utf8')
  for (const match of source.matchAll(/<table/g)) {
    const context = source.slice(Math.max(0, match.index - 400), match.index)
    if (!/(overflow-x-auto|overflow-auto|overflow-x-scroll)/.test(context)) {
      tableMissingWrapper += 1
      failures.push(`${relative(file)}:${lineOf(source, match.index)} table has no overflow-x-auto wrapper`)
    }
  }
}
checks.push(['tables scroll instead of pushing the page sideways', tableMissingWrapper === 0])

// 2. No fixed grid with four or more columns as the mobile default.
let fixedWideGrids = 0
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  for (const match of source.matchAll(/(?<![\w:-])grid-cols-([4-9]|1[0-2])\b/g)) {
    fixedWideGrids += 1
    failures.push(`${relative(file)}:${lineOf(source, match.index)} uses a base grid-cols-${match[1]}; add a breakpoint (e.g. sm:/lg:)`)
  }
}
checks.push(['multi-column grids declare a breakpoint', fixedWideGrids === 0])

// 3. No fixed widths wider than a small phone outside max-w constraints.
let fixedWidths = 0
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  for (const match of source.matchAll(/(?<!max-)(?<![\w-])w-\[(\d{3,})px\]/g)) {
    if (Number(match[1]) >= 320) {
      fixedWidths += 1
      failures.push(`${relative(file)}:${lineOf(source, match.index)} has ${match[0]} which cannot shrink on a 320px screen`)
    }
  }
}
checks.push(['no fixed widths wider than a small phone', fixedWidths === 0])

// 4. The dashboard keeps the agreed 6px outer gutter on phones.
const layout = readFileSync(join(ROOT, 'src/components/DashboardLayout.tsx'), 'utf8')
checks.push(['admin shell keeps the 6px mobile content gutter', layout.includes('px-[6px]')])
if (!layout.includes('px-[6px]')) failures.push('src/components/DashboardLayout.tsx no longer uses px-[6px] on the content wrapper')

// 5. The shell must cap line length and align the header with the content.
checks.push(['admin shell caps the content width', layout.includes('max-w-[1480px]')])
checks.push(['admin shell aligns the header with the content', layout.includes('max-w-[1480px] flex h-[60px]') || layout.includes('max-w-[1480px] items-center')])
if (!layout.includes('max-w-[1480px]')) failures.push('src/components/DashboardLayout.tsx lost its max-w-[1480px] content cap')

for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
if (failures.length) {
  console.log(`\n${failures.length} responsive issue(s):`)
  for (const failure of failures) console.log(`  - ${failure}`)
  process.exit(1)
}
console.log(`\nResponsive guard passed across ${files.length} admin components.`)
