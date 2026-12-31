'use strict'

// Generates plugin.json from the arguments of the plugin.register() call.
// Ported from parcel-plugin-zengine-migrator (Parcel 1).

const acorn = require('acorn')

const keyOf = property => property.key.name || property.key.value

module.exports = contents => {
  const tree = acorn.parse(contents, { ecmaVersion: 'latest' })
  const settings = tree.body.map(getRegisterArguments).filter(Boolean)[0]

  if (!settings) {
    throw new Error('Unable to extract plugin.json information from plugin.register function. Please verify you have a valid plugin.register function in your source code.')
  }

  return JSON.stringify(settings, null, 2)
}

const dimensions = value => value.properties.reduce((map, property) => ({
  ...map,
  [keyOf(property)]: property.value.value
}), {})

function getRegisterArguments (statement) {
  if (!isPluginRegistrationCall(statement)) {
    return false
  }

  return statement.expression.arguments.reduce((settings, arg) => {
    if (arg.type !== 'ObjectExpression') {
      return settings
    }

    let hasInterfaces = false

    arg.properties.forEach(property => {
      if (keyOf(property) === 'icon') {
        settings.icon = property.value.value
      }

      if (keyOf(property) === 'interfaces') {
        hasInterfaces = true

        property.value.elements.forEach(element => {
          if (element.type !== 'ObjectExpression') {
            return
          }

          const view = { src: '/index.html' }

          element.properties.forEach(prop => {
            const key = keyOf(prop)

            if (['type', 'location', 'src', 'hideIcon'].includes(key)) {
              view[key] = prop.value.value

              if (key === 'type' && prop.value.value === 'fullPage' && !Object.hasOwn(view, 'hideIcon')) {
                view.hideIcon = true
              }
            }

            if (key === 'topNav' && prop.value.value === true) {
              view.hideIcon = false
            }

            if (key === 'defaultDimensions' && prop.value.type === 'ObjectExpression') {
              view.defaultDimensions = dimensions(prop.value)
            }
          })

          settings.views.push(view)
        })
      }
    })

    if (!hasInterfaces) {
      const view = { src: '/index.html' }

      arg.properties.forEach(prop => {
        const key = keyOf(prop)

        if (['type', 'location', 'src'].includes(key)) {
          view[key] = prop.value.value
        }

        if (key === 'fullPage' && prop.value.value === true) {
          view.type = 'fullPage'

          if (!Object.hasOwn(view, 'hideIcon')) {
            view.hideIcon = true
          }
        }

        if (key === 'topNav') {
          view.hideIcon = !prop.value.value
        }

        if (key === 'defaultDimensions' && prop.value.type === 'ObjectExpression') {
          view.defaultDimensions = dimensions(prop.value)
        }
      })

      settings.views.push(view)
    }

    return settings
  }, { views: [] })
}

function isPluginRegistrationCall (node) {
  return node.type === 'ExpressionStatement' &&
    node.expression.type === 'CallExpression' &&
    node.expression.callee.type === 'MemberExpression' &&
    node.expression.callee.object.name === 'plugin' &&
    node.expression.callee.property.name === 'register' &&
    !node.expression.arguments.some(arg => arg.type !== 'Literal' && arg.type !== 'ObjectExpression')
}
