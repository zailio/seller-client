// The whole seller website (home page), or its 404 page. Same component on the public site (Server Component)
// and in the Studio preview (inside the client tree, with rc.edit set).
import { themeVars, fontHref } from '../../lib/theme';
import { storeInfoUrl, MAIN_ORIGIN } from '../../lib/config';
import { Announcement, Header, Footer, Widgets } from './Chrome';
import Sections from './Sections';
import { cx } from './parts';
import s from './site.module.css';

export function SiteShell({ rc, children, previewBar = false }) {
  const vars = themeVars(rc.config.theme);
  const hasWidgets = (rc.config.widgets || []).some((w) => w && w.enabled !== false);
  return (
    <div className={cx(s.shell, rc.edit?.editing && s.editing, rc.edit?.spacing && s.spacingMode)} style={vars} {...(hasWidgets ? { 'data-widgets': '' } : {})}>
      {/* React hoists these into <head>; only the chosen font pair is loaded */}
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={fontHref(rc.config.theme)} precedence="default" />
      <div className={s.store}>
        {previewBar && <div className={s.previewBar} role="status">Preview of unpublished changes · only you can see this link</div>}
        <a className={s.skip} href="#main">Skip to content</a>
        {rc.vacation && <div className={s.vacationBar} role="status">We&apos;re on a break. You can browse, but ordering is paused.</div>}
        <Announcement rc={rc} />
        <Header rc={rc} themeStyle={vars} />
        <main id="main" className={s.main}>{children}</main>
        <Footer rc={rc} />
      </div>
      <Widgets rc={rc} />
    </div>
  );
}

export default function Site({ rc, previewBar = false }) {
  return <SiteShell rc={rc} previewBar={previewBar}><Sections rc={rc} sections={rc.config.sections} /></SiteShell>;
}

export function NotFoundView({ rc }) {
  return (
    <SiteShell rc={rc}>
      <div className={cx(s.container, s.notFound)}>
        <span className={s.notFoundCode} aria-hidden="true">404</span>
        <h1>This page does not exist</h1>
        <p className={s.muted}>The link may be old, or the page has moved. Everything from {rc.config.brand.name || rc.storeName} is on the home page and on AajTeq.</p>
        <div className={s.notFoundLinks}>
          <a className={s.btn} href={rc.home}>Go to the home page</a>
          <a className={cx(s.btn, s.btnOutline)} href={rc.sub ? storeInfoUrl(rc.sub) : MAIN_ORIGIN}>All products on AajTeq</a>
        </div>
      </div>
    </SiteShell>
  );
}
