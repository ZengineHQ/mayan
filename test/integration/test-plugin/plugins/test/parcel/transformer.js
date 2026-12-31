'use strict'

// Parcel 2 transformer that interpolates the legacy plugin sources into the
// wrapper files, replacing parcel-plugin-zengine-migrator (Parcel 1):
//
//   wrapper/index.html   %PLUGIN_HTML%
//   wrapper/plugin.js    /* PLUGIN_JS */
//   wrapper/plugin.scss  /* PLUGIN_CSS */

const path = require('path')
const { Transformer } = require('@parcel/plugin')
const { build, mayaJSONPath } = require('./legacy')

const root = path.resolve(__dirname, '..')

module.exports = new Transformer({
  async transform ({ asset, options }) {
    const legacy = build(root, options.env.ZENGINE_ENV)

    // Rebuild whenever a legacy source, the environment or maya.json changes.
    asset.invalidateOnEnvChange('ZENGINE_ENV')
    asset.invalidateOnFileChange(mayaJSONPath(root))
    asset.invalidateOnFileChange(path.join(root, 'package.json'))
    asset.invalidateOnFileCreate({ glob: path.join(root, 'src', '**', '*') })
    asset.invalidateOnFileCreate({ filePath: path.join(root, 'plugin-register.js') })
    legacy.files.forEach(file => asset.invalidateOnFileChange(file))

    const code = await asset.getCode()

    switch (asset.type) {
      case 'html':
        asset.setCode(code.replace('%PLUGIN_HTML%', () => legacy.html))
        break
      case 'js':
        asset.setCode(code.replace(/\/\*\s*PLUGIN_JS\s*\*\//, () => legacy.js))
        break
      case 'scss':
      case 'sass':
        asset.setCode(code.replace(/\/\*\s*PLUGIN_CSS\s*\*\//, () => legacy.scss.trim().length ? legacy.scss : legacy.css))
        break
    }

    return [asset]
  }
})
