'use strict'

// Legacy plugin builder, ported from parcel-plugin-zengine-migrator (Parcel 1).
//
// Concatenates the legacy sources (common dependencies, legacyDependencies,
// ./src and plugin-register.js) by type and applies the namespace and route
// from maya.json, ready to be interpolated into the wrapper files.

const fs = require('fs')
const path = require('path')

const TYPES = { '.js': 'js', '.css': 'css', '.html': 'html', '.scss': 'scss', '.sass': 'scss' }

const kebabToCamelCase = string => string.replace(/-(.)/g, (match, first) => first.toUpperCase())

const camelCaseToKebab = string => string.toString().trim()
  .replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)
  .toLowerCase()

const wgnTransformer = (contents, namespace) => contents
  .replace(/wgn([A-Za-z])/g, (match, first) => `${kebabToCamelCase(namespace)}${first.toUpperCase()}`)
  .replace(/wgn-/g, () => `${camelCaseToKebab(namespace)}-`)
  .replace(/wgn/g, () => namespace)

const replaceRouteTransformer = (contents, route) => contents.replace(/{replace-route}/g, () => route)

const mayaJSONPath = root => path.resolve(root, '..', '..', 'maya.json')

/**
 * Namespace and route of the plugin for an environment of maya.json.
 *
 * @param {string} root plugin folder
 * @param {string} env environment key, as passed by mayan in ZENGINE_ENV
 * @returns {{ namespace: string, route: string }}
 */
function getSettings (root, env) {
  const file = mayaJSONPath(root)

  if (!fs.existsSync(file)) {
    return { namespace: 'default', route: 'default' }
  }

  const name = path.basename(root)
  const environments = JSON.parse(fs.readFileSync(file, 'utf8')).environments || {}
  const plugin = environments[env] && environments[env].plugins && environments[env].plugins[name]

  if (!plugin || !plugin.namespace) {
    throw new Error(`maya.json has no namespace for the "${name}" plugin in the "${env}" environment (ZENGINE_ENV).`)
  }

  return { namespace: plugin.namespace, route: plugin.route || plugin.namespace }
}

function collectDirectory (dir, sources) {
  const entities = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)
  const dirs = []

  for (const entity of entities) {
    const fullPath = path.resolve(dir, entity.name)

    if (entity.isDirectory()) {
      dirs.push(fullPath)
    } else if (entity.isFile() || entity.isSymbolicLink()) {
      collectFile(fullPath, sources)
    }
  }

  dirs.forEach(child => collectDirectory(child, sources))
}

function collectFile (file, sources) {
  const type = TYPES[path.extname(file)]

  if (type && fs.statSync(file).isFile()) {
    sources.files.push(file)
    sources.content[type].push(fs.readFileSync(file, 'utf8'))
  }
}

/**
 * Build the legacy plugin sources.
 *
 * @param {string} root plugin folder
 * @param {string} env environment key
 * @returns {{ files: string[], js: string, css: string, scss: string, html: string }}
 */
function build (root, env) {
  const sources = { files: [], content: { js: [], css: [], scss: [], html: [] } }
  const rel = (...segments) => path.resolve(root, ...segments)

  // Common dependencies shared between the plugins of a repository.
  if (fs.existsSync(rel('dependencies'))) {
    sources.files.push(rel('dependencies'))

    fs.readFileSync(rel('dependencies'), 'utf8').split('\n').filter(Boolean).forEach(dep => {
      if (fs.existsSync(rel('..', 'common', dep, 'src'))) {
        collectDirectory(rel('..', 'common', dep, 'src'), sources)
      }
    })
  }

  // Legacy dependencies installed from npm.
  const { legacyDependencies } = JSON.parse(fs.readFileSync(rel('package.json'), 'utf8'))

  Object.keys(legacyDependencies || {}).forEach(dep => {
    if (fs.existsSync(rel('node_modules', dep, 'src'))) {
      collectDirectory(rel('node_modules', dep, 'src'), sources)
    }
  })

  if (fs.existsSync(rel('src'))) {
    collectDirectory(rel('src'), sources)

    // plugin-register.js goes last, so it is injected into the bundle last.
    if (fs.existsSync(rel('plugin-register.js'))) {
      collectFile(rel('plugin-register.js'), sources)
    }
  }

  const { namespace, route } = getSettings(root, env)
  const join = type => wgnTransformer(sources.content[type].join('\n\n'), namespace)

  return {
    files: sources.files,
    js: wgnTransformer(replaceRouteTransformer(sources.content.js.join('\n\n'), route), namespace),
    css: join('css'),
    scss: join('scss'),
    html: join('html')
  }
}

module.exports = { build, getSettings, mayaJSONPath, wgnTransformer, replaceRouteTransformer }
