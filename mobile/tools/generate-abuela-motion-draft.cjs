'use strict';

const {buildMotion, writeDraft} = require('./generate-grandparent-motion-draft.cjs');
if (require.main === module) writeDraft('abuela');
module.exports = {buildMotion};
