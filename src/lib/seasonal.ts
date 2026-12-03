/**
 * Christmas mode: a purely visual layer for the public pages (snow, navbar lights,
 * Santa hat on the logo, festive accents and copy). It never touches prices,
 * plans, credits, checkout or any data.
 *
 * To turn it off in January: set this to false and deploy. Every seasonal element
 * checks this flag, so nothing else needs to change. The components and styles
 * live in src/components/seasonal/ and can stay for next year.
 */
export const CHRISTMAS_MODE = true
