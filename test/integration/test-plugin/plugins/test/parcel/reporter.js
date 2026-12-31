'use strict'

// Parcel 2 reporter that completes the build output, replacing
// parcel-plugin-zengine-migrator (Parcel 1):
//
//   - the bundle loaded as a classic script instead of a module
//   - plugin.json generated from the plugin.register() arguments
//   - tinymce skins
//   - ace workers

const fs = require('fs')
const path = require('path')
const { Reporter } = require('@parcel/plugin')
const { build } = require('./legacy')
const registerExtractor = require('./register-extractor')

const root = path.resolve(__dirname, '..')

module.exports = new Reporter({
  async report ({ event, options }) {
    if (event.type !== 'buildSuccess') {
      return
    }

    const bundles = event.bundleGraph.getBundles()

    // Parcel 2 loads the bundle as <script type="module">, which runs all of
    // it in strict mode. Legacy libraries such as firebase 2 rely on sloppy
    // mode (`this` being the window in a plain function call), so the bundle
    // is loaded as a classic script, as Parcel 1 did.
    for (const bundle of bundles) {
      if (bundle.type === 'html' && fs.existsSync(bundle.filePath)) {
        const html = await fs.promises.readFile(bundle.filePath, 'utf8')
        const classic = html.replace(/<script\s+type=(["']?)module\1(?=[\s>])/g, '<script')

        if (classic !== html) {
          await fs.promises.writeFile(bundle.filePath, classic)
        }
      }
    }

    const distDirs = new Set(bundles.map(bundle => bundle.target.distDir))

    for (const distDir of distDirs) {
      await fs.promises.mkdir(distDir, { recursive: true })

      if (fs.existsSync(path.join(root, 'src'))) {
        const { js } = build(root, options.env.ZENGINE_ENV)

        await fs.promises.writeFile(path.join(distDir, 'plugin.json'), registerExtractor(js))
      }

      const skins = path.join(root, 'node_modules', 'tinymce', 'skins')

      if (fs.existsSync(skins) && !fs.existsSync(path.join(distDir, 'skins'))) {
        await fs.promises.cp(skins, path.join(distDir, 'skins'), { recursive: true })
      }

      const ace = path.join(root, 'node_modules', 'ace-builds', 'src-min-noconflict')

      if (fs.existsSync(ace) && !fs.existsSync(path.join(distDir, 'worker-css.js'))) {
        for (const name of await fs.promises.readdir(ace)) {
          if (name.startsWith('worker-') && name.endsWith('.js')) {
            await fs.promises.copyFile(path.join(ace, name), path.join(distDir, name))
          }
        }
      }
    }
  }
})
