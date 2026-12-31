'use strict'

// Parcel 2 resolver that keeps the Parcel 1 meaning of absolute URLs.
//
// Parcel 1 resolved `/fonts/wizehive.woff` against the folder of the entry
// file (./wrapper), Parcel 2 resolves it against the project root. The wrapper
// stylesheets rely on the former.

const fs = require('fs')
const path = require('path')
const { Resolver } = require('@parcel/plugin')

const wrapper = path.resolve(__dirname, '..', 'wrapper')

module.exports = new Resolver({
  async resolve ({ specifier, dependency }) {
    if (dependency.specifierType !== 'url' || !specifier.startsWith('/') || specifier.startsWith('//')) {
      return null
    }

    const filePath = path.join(wrapper, decodeURIComponent(specifier.split(/[?#]/)[0]))

    if (!fs.existsSync(filePath)) {
      return null
    }

    return { filePath, invalidateOnFileChange: [filePath] }
  }
})
