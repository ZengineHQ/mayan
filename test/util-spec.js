'use strict'

const { PassThrough } = require('stream')
const { confirm } = require('../lib/util')

// Drive the confirm prompt with a scripted answer over in-memory streams.
const ask = (answer, options = {}) => {
  const input = new PassThrough()
  const output = new PassThrough()
  const promise = confirm('Proceed?', { input, output, ...options })

  input.end(`${answer}\n`)

  return promise.then(result => ({ result, prompt: output.read().toString() }))
}

describe('util.confirm', () => {
  it('defaults to yes on an empty answer', async () => {
    const { result, prompt } = await ask('')

    expect(result).to.equal(true)
    expect(prompt).to.equal('Proceed? (Y/n) ')
  })

  it('honours a default of no on an empty answer', async () => {
    const { result, prompt } = await ask('', { defaultYes: false })

    expect(result).to.equal(false)
    expect(prompt).to.equal('Proceed? (y/N) ')
  })

  it('accepts y, yes and true in any case', async () => {
    for (const answer of ['y', 'Y', 'yes', 'YES', 'true', ' Yes ']) {
      expect((await ask(answer)).result, `answer "${answer}"`).to.equal(true)
    }
  })

  it('treats anything else as no', async () => {
    for (const answer of ['n', 'N', 'no', 'nope', 'yess', 'false', 'maybe']) {
      expect((await ask(answer)).result, `answer "${answer}"`).to.equal(false)
    }
  })
})

describe('util.copyDir', () => {
  const fs = require('fs')
  const os = require('os')
  const path = require('path')
  const { copyDir } = require('../lib/util')

  let root

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mayan-copydir-'))
    fs.mkdirSync(path.join(root, 'src', 'nested'), { recursive: true })
    fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'a')
    fs.writeFileSync(path.join(root, 'src', 'nested', 'b.txt'), 'b')
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('copies a directory tree into a new destination', async () => {
    await copyDir(path.join(root, 'src'), path.join(root, 'dest'))

    expect(fs.readFileSync(path.join(root, 'dest', 'a.txt'), 'utf8')).to.equal('a')
    expect(fs.readFileSync(path.join(root, 'dest', 'nested', 'b.txt'), 'utf8')).to.equal('b')
  })

  it('replaces an existing destination instead of merging into it', async () => {
    fs.mkdirSync(path.join(root, 'dest', 'stale'), { recursive: true })
    fs.writeFileSync(path.join(root, 'dest', 'stale', 'old.txt'), 'old')
    fs.writeFileSync(path.join(root, 'dest', 'a.txt'), 'outdated')

    await copyDir(path.join(root, 'src'), path.join(root, 'dest'))

    expect(fs.existsSync(path.join(root, 'dest', 'stale'))).to.equal(false)
    expect(fs.readFileSync(path.join(root, 'dest', 'a.txt'), 'utf8')).to.equal('a')
  })

  it('rejects when the source does not exist', async () => {
    await expect(copyDir(path.join(root, 'missing'), path.join(root, 'dest'))).to.be.rejected
  })
})

describe('util build checks', () => {
  const fs = require('fs')
  const os = require('os')
  const path = require('path')
  const { execSync } = require('child_process')
  const util = require('../lib/util')

  let root
  let log
  let logged

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mayan-checks-'))
    logged = []
    log = console.log
    console.log = message => logged.push(message)
  })

  afterEach(() => {
    console.log = log
    fs.rmSync(root, { recursive: true, force: true })
  })

  const writePackage = pkg => fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg))

  const writeRunner = files => {
    Object.entries(files).forEach(([name, content]) => {
      const file = path.join(root, '_runner', name)

      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, content)
    })
  }

  describe('parcelMajorVersion', () => {
    it('reports Parcel 1 for parcel-bundler', () => {
      expect(util.parcelMajorVersion({ devDependencies: { 'parcel-bundler': '^1.12.3' } })).to.equal(1)
    })

    it('reads the major version of the parcel package', () => {
      expect(util.parcelMajorVersion({ devDependencies: { parcel: '^2.12.0' } })).to.equal(2)
      expect(util.parcelMajorVersion({ dependencies: { parcel: '~1.9.7' } })).to.equal(1)
    })

    it('treats a tag as Parcel 2', () => {
      expect(util.parcelMajorVersion({ devDependencies: { parcel: 'latest' } })).to.equal(2)
    })

    it('reports Parcel 1 while parcel-bundler is still installed next to parcel', () => {
      expect(util.parcelMajorVersion({ devDependencies: { parcel: '^2.12.0', 'parcel-bundler': '^1.12.3' } })).to.equal(1)
    })

    it('returns null without a parcel dependency', () => {
      expect(util.parcelMajorVersion({ dependencies: { lodash: '^4.0.0' } })).to.equal(null)
      expect(util.parcelMajorVersion({})).to.equal(null)
    })
  })

  describe('checkParcelVersion', () => {
    it('stays quiet for a plugin on Parcel 2', () => {
      writePackage({ devDependencies: { parcel: '^2.12.0' } })

      expect(util.checkParcelVersion(root)).to.equal(true)
      expect(logged).to.have.length(0)
    })

    it('warns for a plugin on Parcel 1', () => {
      writePackage({ devDependencies: { 'parcel-bundler': '^1.12.3' } })

      expect(util.checkParcelVersion(root)).to.equal(false)
      expect(logged).to.have.length(1)
      expect(logged[0]).to.include('has not been updated to Parcel 2').and.to.include('it uses Parcel 1')
    })

    it('warns when there is no parcel dependency', () => {
      writePackage({})

      expect(util.checkParcelVersion(root)).to.equal(false)
      expect(logged[0]).to.include('no parcel dependency was found')
    })

    it('warns when package.json cannot be read', () => {
      expect(util.checkParcelVersion(root)).to.equal(false)
      expect(logged[0]).to.include('Could not read')
    })
  })

  describe('directoryChecksum', () => {
    it('matches the shasum pipeline', async function () {
      if (process.platform === 'win32') {
        return this.skip()
      }

      writeRunner({ 'bin/www': 'server', 'app.js': 'app', 'lib/deep/file.js': 'deep' })

      const expected = execSync(
        "(find ./_runner -type f -exec shasum {} + | awk '{print $1}';) | LC_ALL=C sort | shasum",
        { cwd: root }
      ).toString().split(' ')[0]

      expect(await util.directoryChecksum(path.join(root, '_runner'))).to.equal(expected)
    })

    it('changes when a file changes', async () => {
      writeRunner({ 'app.js': 'app' })
      const before = await util.directoryChecksum(path.join(root, '_runner'))

      writeRunner({ 'app.js': 'changed' })

      expect(await util.directoryChecksum(path.join(root, '_runner'))).to.not.equal(before)
    })
  })

  describe('checkRunnerChecksum', () => {
    let expectedRunnerChecksum

    beforeEach(() => {
      expectedRunnerChecksum = util.expectedRunnerChecksum
    })

    afterEach(() => {
      util.expectedRunnerChecksum = expectedRunnerChecksum
    })

    it('expects the runner with the lambda and firebase fixes', () => {
      expect(util.expectedRunnerChecksum()).to.equal('6858222b88fd353dcd7b650244593c8c0d1a6b22')
    })

    it('stays quiet when the runner matches', async () => {
      writeRunner({ 'app.js': 'app' })
      const checksum = await util.directoryChecksum(path.join(root, '_runner'))

      util.expectedRunnerChecksum = () => checksum

      expect(await util.checkRunnerChecksum(root)).to.equal(true)
      expect(logged).to.have.length(0)
    })

    it('warns when the runner does not match', async () => {
      writeRunner({ 'app.js': 'app' })

      expect(await util.checkRunnerChecksum(root)).to.equal(false)
      expect(logged).to.have.length(1)
      expect(logged[0]).to.include('is out of date')
        .and.to.include('6858222b88fd353dcd7b650244593c8c0d1a6b22')
        .and.to.include('long running lambdas and firebase token expirations')
    })

    it('warns when there is no runner', async () => {
      expect(await util.checkRunnerChecksum(root)).to.equal(false)
      expect(logged[0]).to.include('No _runner directory found')
    })
  })
})
