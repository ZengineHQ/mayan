'use strict'

// Parcel 2 transformer that leaves an asset untouched.
//
// Parcel 2 extracts every inline <script>, including AngularJS templates
// (<script type="text/ng-template">), and has no transformer for them. This
// keeps their content as written, so it is inlined back into the page.

const { Transformer } = require('@parcel/plugin')

module.exports = new Transformer({
  transform ({ asset }) {
    return [asset]
  }
})
