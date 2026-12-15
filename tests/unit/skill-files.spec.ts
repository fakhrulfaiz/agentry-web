import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildSkillZip, isMarkdownFile, resolveFile, skillTree, skillZipName, stripFrontmatter } from '@/skills/skill-files'

describe('skill files', () => {
  it('nests files, folders first', () => {
    const tree = skillTree([{ path: 'SKILL.md', bytes: 5 }, { path: 'scripts/run.sh', bytes: 12 }])
    expect(tree.map((n) => n.name)).toEqual(['scripts', 'SKILL.md'])
    expect(tree[0]!.children[0]).toMatchObject({ path: 'scripts/run.sh', size: 12 })
  })
  it('falls back to SKILL.md or the first file', () => {
    expect(resolveFile([{ path: 'SKILL.md' }, { path: 'a.md' }], 'nope/x.md')).toBe('SKILL.md')
    expect(resolveFile([{ path: 'a.md' }], null)).toBe('a.md')
    expect(resolveFile([{ path: 'a.md' }, { path: 'b.md' }], 'b.md')).toBe('b.md')
    expect(resolveFile([], null)).toBe('SKILL.md')
  })
  it('knows markdown and strips frontmatter', () => {
    expect(isMarkdownFile('README.MD')).toBe(true)
    expect(isMarkdownFile('run.sh')).toBe(false)
    expect(stripFrontmatter('---\nname: x\n---\nbody')).toBe('body')
  })
  it('zips under the skill folder as UTF-8', () => {
    const out = unzipSync(buildSkillZip('my skill', [{ path: 'SKILL.md', content: 'hi' }, { path: 'scripts/a.py', content: 'é' }]))
    expect(Object.keys(out).sort()).toEqual(['my skill/SKILL.md', 'my skill/scripts/a.py'])
    expect(strFromU8(out['my skill/scripts/a.py']!)).toBe('é')
  })
  it('names the zip safely', () => {
    expect(skillZipName('my skill:v2')).toBe('my-skill-v2.zip')
  })
})
