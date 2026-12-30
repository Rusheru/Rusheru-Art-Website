import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import type { AppTab, PublicGalleryItem, ReactionMap, ShopItem, SiteSettings, Sketchbook, ThemeMode } from './types/cms';
import {
  DEFAULT_SITE_SETTINGS,
  checkIsSuperAdmin,
  fetchPublicGallery,
  fetchPublicShopItems,
  fetchSiteSettings,
  fetchSketchbooks,
  supabase,
} from './lib/supabase';
import { SketchBackdrop } from './components/layout/SketchBackdrop';
import { LiquidGlassDock } from './components/layout/LiquidGlassDock';
import { StudioHomeView } from './components/views/StudioHomeView';

const GalleryView = lazy(() =>
  import('./components/views/GalleryView').then((m) => ({ default: m.GalleryView })),
);
const SketchbookView = lazy(() =>
  import('./components/views/SketchbookView').then((m) => ({ default: m.SketchbookView })),
);
const ShopAuctionView = lazy(() =>
  import('./components/views/ShopAuctionView').then((m) => ({ default: m.ShopAuctionView })),
);
const VerifyCoaView = lazy(() =>
  import('./components/views/VerifyCoaView').then((m) => ({ default: m.VerifyCoaView })),
);
const AdminCmsView = lazy(() =>
  import('./components/views/AdminCmsView').then((m) => ({ default: m.AdminCmsView })),
);

function parseRouteFromLocation(): { tab: AppTab; certNo: string | null; fromQr: boolean } {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  const certParam = params.get('cert') || params.get('no');
  const sourceQr = params.get('source') === 'qr' || hash === 'scan';

  if (certParam) {
    return { tab: 'verify', certNo: certParam.trim().toUpperCase(), fromQr: true };
  }
  if (sourceQr || hash === 'verify' || params.get('tab') === 'verify') {
    return { tab: 'verify', certNo: null, fromQr: sourceQr };
  }
  if (hash === 'admin' || params.get('tab') === 'admin') {
    return { tab: 'admin', certNo: null, fromQr: false };
  }
  if (hash === 'gallery' || params.get('tab') === 'gallery') {
    return { tab: 'gallery', certNo: null, fromQr: false };
  }
  if (hash === 'sketchbook' || params.get('tab') === 'sketchbook') {
    return { tab: 'sketchbook', certNo: null, fromQr: false };
  }
  if (hash === 'shop' || params.get('tab') === 'shop') {
    return { tab: 'shop', certNo: null, fromQr: false };
  }
  return { tab: 'studio', certNo: null, fromQr: false };
}

export function App() {
  const initialRoute = parseRouteFromLocation();

  const [activeTab, setActiveTab] = useState<AppTab>(initialRoute.tab);
  const [initialCertNo, setInitialCertNo] = useState<string | null>(initialRoute.certNo);
  const [arrivedFromQr, setArrivedFromQr] = useState<boolean>(initialRoute.fromQr);

  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = window.localStorage.getItem('rusheru_theme');
    return saved === 'dark' || saved === 'light' ? saved : 'light';
  });

  const [gallery, setGallery] = useState<PublicGalleryItem[]>([]);
  const [shopItems, setShopItems] = useState<ShopItem[]>([]);
  const [sketchbooks, setSketchbooks] = useState<Sketchbook[]>([]);
  const [loading, setLoading] = useState(true);

  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0D0E11' : '#F4F1EA');
    window.localStorage.setItem('rusheru_theme', theme);
  }, [theme]);

  // Listen for hash changes so #scan / #verify / #admin work anytime
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseRouteFromLocation();
      setActiveTab(parsed.tab);
      if (parsed.certNo) setInitialCertNo(parsed.certNo);
      if (parsed.fromQr) setArrivedFromQr(true);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshAuth = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setUserEmail(data.session?.user?.email ?? null);
    const adminOk = await checkIsSuperAdmin();
    setIsAdmin(adminOk);
  }, []);

  const refreshAllData = useCallback(async () => {
    try {
      const [sRes, gRes, shRes, skRes] = await Promise.allSettled([
        fetchSiteSettings(),
        fetchPublicGallery(),
        fetchPublicShopItems(),
        fetchSketchbooks(),
      ]);
      if (sRes.status === 'fulfilled') {
        setSettings(sRes.value);
        if (
          !window.localStorage.getItem('rusheru_theme') &&
          (sRes.value.default_theme === 'dark' || sRes.value.default_theme === 'light')
        ) {
          setTheme(sRes.value.default_theme);
        }
      }
      if (gRes.status === 'fulfilled') setGallery(gRes.value);
      if (shRes.status === 'fulfilled') setShopItems(shRes.value);
      if (skRes.status === 'fulfilled') setSketchbooks(skRes.value);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAllData();
    void refreshAuth();

    const { data: authSub } = supabase.auth.onAuthStateChange(() => {
      void refreshAuth();
    });
    return () => {
      authSub.subscription.unsubscribe();
    };
  }, [refreshAllData, refreshAuth]);

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    const nextHash = tab === 'studio' ? '' : `#${tab}`;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
    window.scrollTo(0, 0);
  };

  const handleReactionUpdated = (artworkId: string, counts: ReactionMap) => {
    setGallery((prev) =>
      prev.map((item) => (item.id === artworkId ? { ...item, onsite_reactions: counts } : item)),
    );
  };

  return (
    <div className="relative min-h-svh">
      {/* Real Hand-Drawn Sketch Canvas Behind iOS Liquid Glass */}
      <SketchBackdrop settings={settings} />

      {/* Floating iOS Liquid Glass Navigation Dock */}
      <LiquidGlassDock
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        isAdmin={isAdmin}
        settings={settings}
      />

      {/* Main Content Container */}
      <main className="relative z-10 max-w-6xl mx-auto px-3.5 sm:px-6 pt-20 sm:pt-28">
        <Suspense
          fallback={
            <div className="liquid-glass rounded-[28px] p-10 text-center text-sm text-[var(--ink-secondary)]">
              Loading studio view...
            </div>
          }
        >
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'studio' && (
              <StudioHomeView
                settings={settings}
                featuredWorks={gallery}
                onNavigate={handleSelectTab}
              />
            )}
            {activeTab === 'gallery' && (
              <GalleryView
                items={gallery}
                loading={loading}
                onReactionUpdated={handleReactionUpdated}
              />
            )}
            {activeTab === 'sketchbook' && (
              <SketchbookView
                sketchbooks={sketchbooks}
                loading={loading}
                isAdmin={isAdmin}
                onRefresh={async () => {
                  const sk = await fetchSketchbooks();
                  setSketchbooks(sk);
                }}
              />
            )}
            {activeTab === 'shop' && (
              <ShopAuctionView
                items={shopItems}
                loading={loading}
                settings={settings}
                onRefreshShop={async () => {
                  const sh = await fetchPublicShopItems();
                  setShopItems(sh);
                }}
              />
            )}
            {activeTab === 'verify' && (
              <VerifyCoaView
                settings={settings}
                initialCertNo={initialCertNo}
                arrivedFromQr={arrivedFromQr}
              />
            )}
            {activeTab === 'admin' && (
              <AdminCmsView
                isAdmin={isAdmin}
                userEmail={userEmail}
                settings={settings}
                sketchbooks={sketchbooks}
                onAuthChanged={refreshAuth}
                onDataMutated={refreshAllData}
              />
            )}
          </motion.div>
        </Suspense>
      </main>
    </div>
  );
}

export default App;
