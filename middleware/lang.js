'use strict';
const { SUPPORTED, buildLocals } = require('../i18n');
const { institutionList } = require('../utils/institutions');
const pickLists = require('../utils/pickLists');

/** Picks the language from the "lang" cookie (default from DEFAULT_LANG) and prepares template helpers. */
function languageMiddleware(config) {
  return function language(req, res, next) {
    const c = req.cookies && req.cookies.lang;
    const lang = SUPPORTED.includes(c) ? c : config.defaultLang;
    Object.assign(res.locals, buildLocals(lang, config));
    res.locals.institutionList = institutionList;
    res.locals.pickLists = pickLists; // lists for the type-or-pick boxes
    // Used by the language switch link; POST pages are overridden by the controller.
    res.locals.currentUrl = req.method === 'GET' ? req.originalUrl : req.path;
    res.locals.currentPath = req.path;
    next();
  };
}

module.exports = { languageMiddleware };
