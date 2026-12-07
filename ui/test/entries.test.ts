import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as charts from '../src/charts-index.ts'
import * as main from '../src/index.ts'

const srcDir = resolve(import.meta.dirname, '../src')

/** The relative modules a source file imports, resolved to files under src. */
function relativeImports(file: string): string[] {
  const source = readFileSync(file, 'utf8')
  const specifiers = [...source.matchAll(/from '(\.[^']+)'/g)].map((match) => match[1] as string)
  return specifiers.map((specifier) => resolve(dirname(file), specifier))
}

/** Every file reachable from a module through relative imports. */
function reachable(entry: string): Set<string> {
  const seen = new Set<string>()
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop() as string
    if (seen.has(file)) continue
    seen.add(file)
    queue.push(...relativeImports(file))
  }
  return seen
}

describe('entries', () => {
  it('keeps the chart components out of the main barrel and in the charts entry', () => {
    for (const name of ['LineChart', 'ColumnChart']) {
      expect(main).not.toHaveProperty(name)
      expect(charts).toHaveProperty(name)
    }
    expect(main).toHaveProperty('ChartCard')
  })

  it('never reaches recharts from the main entry', () => {
    const files = [...reachable(join(srcDir, 'index.ts'))]
    expect(files.filter((file) => file.endsWith('charts.tsx'))).toEqual([])
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/from 'recharts'/)
    }
  })
})
