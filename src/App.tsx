import React, { useEffect, useState } from 'react';
import { AppProvider, useApp, Route } from './context/AppContext';
import { BottomNav } from './components/BottomNav';
import { HomeScreen } from './screens/HomeScreen';
import { MarketsScreen } from './screens/MarketsScreen';
import { CalculatorScreen } from './screens/CalculatorScreen';
import { CitiesScreen, CityDetail } from './screens/CitiesScreen';
import { ArticlesScreen, ArticleDetail } from './screens/ArticlesScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { MoreScreen, AboutScreen } from './screens/MoreScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { PushPrompt } from './components/PushPrompt';
import { UpdatePrompt } from './components/UpdatePrompt';
import { initAds, setBannerVisible, subscribeBanner } from './services/ads';

/** يربط زر الرجوع في أندرويد وشريط الحالة (يعمل فقط داخل التطبيق الأصلي) */
const NativeBridge: React.FC = () => {
  const { back, isDarkMode } = useApp();

  useEffect(() => {
    let remove: (() => void) | undefined;
    (async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;
        const { App } = await import('@capacitor/app');
        const h = await App.addListener('backButton', () => {
          if (!back()) App.exitApp();
        });
        remove = () => h.remove();
      } catch {}
    })();
    return () => remove?.();
  }, [back]);

  useEffect(() => {
    (async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        await StatusBar.setStyle({ style: isDarkMode ? Style.Dark : Style.Light });
        await StatusBar.setBackgroundColor({ color: isDarkMode ? '#0C1210' : '#F3F6F4' });
      } catch {}
    })();
  }, [isDarkMode]);

  return null;
};

const renderRoute = (r: Route, back: () => boolean) => {
  const onBack = () => void back();
  switch (r.name) {
    case 'history': return <HistoryScreen onBack={onBack} />;
    case 'articles': return <ArticlesScreen onBack={onBack} />;
    case 'article': return <ArticleDetail article={r.article} onBack={onBack} />;
    case 'city': return <CityDetail cityKey={r.city.city_key} onBack={onBack} />;
    case 'about': return <AboutScreen onBack={onBack} />;
    case 'notifications': return <NotificationsScreen onBack={onBack} />;
  }
};

/** فراغ بين البنر وشريط التنقل (dp) — سياسة AdMob: لا بنر ملاصق للأزرار لتفادي النقر بالخطأ. */
const BANNER_GAP = 12;

/**
 * الهامش السفلي للبنر، أو null إن لم يكن التخطيط سليماً (مثلاً محرّك قديم لم يطبّق التنسيق).
 * عندها لا نعرض البنر إطلاقاً، لأنه طبقة فوق الصفحة وقد يغطي المحتوى أو الأزرار.
 */
export const bannerMarginFor = (nav: Element | null): number | null => {
  if (!nav) return null;
  const cs = getComputedStyle(nav);
  const box = nav.getBoundingClientRect();
  const atBottom = Math.abs(window.innerHeight - box.bottom) <= 2;
  const noPageScroll = document.documentElement.scrollHeight <= window.innerHeight + 2;
  if (cs.display !== 'grid' || !atBottom || !noPageScroll || box.height < 40) return null;
  return box.height - (parseFloat(cs.paddingBottom) || 0) + BANNER_GAP; // الإضافة نفسها تضيف هامش الحافة الآمنة
};

/** مساحة البنر: شريط صغير فوق شريط التنقل في شاشة الأسواق فقط، لا يغطي أي محتوى. */
const BannerSlot: React.FC<{ active: boolean }> = ({ active }) => {
  const [h, setH] = useState(0);
  useEffect(() => subscribeBanner(setH), []);
  useEffect(() => {
    const check = () => {
      const margin = bannerMarginFor(document.querySelector('nav[aria-label="التنقل الرئيسي"]'));
      setBannerVisible(active && margin !== null, margin ?? 0);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [active]);
  if (!active || h <= 0) return null;
  return (
    <div data-banner-slot className="shrink-0 border-t border-line bg-surface" style={{ height: h + 16 + BANNER_GAP }}>
      <div className="h-4 text-center text-[10px] leading-4 text-muted">إعلان</div>
    </div>
  );
};

const Shell: React.FC = () => {
  const { tab, stack, back } = useApp();
  const top = stack[stack.length - 1];
  useEffect(() => { void initAds(); }, []);

  return (
    <div className="mx-auto flex h-full max-w-[520px] flex-col bg-bg" dir="rtl">
      <NativeBridge />
      <main key={top ? `${top.name}-${stack.length}` : tab} className="screen-enter flex min-h-0 flex-1 flex-col">
        {top ? (
          renderRoute(top, back)
        ) : tab === 'home' ? (
          <HomeScreen />
        ) : tab === 'markets' ? (
          <MarketsScreen />
        ) : tab === 'calculator' ? (
          <CalculatorScreen />
        ) : tab === 'cities' ? (
          <CitiesScreen />
        ) : (
          <MoreScreen />
        )}
      </main>
      <BannerSlot active={!top && tab === 'markets'} />
      <BottomNav />
      <PushPrompt />
      <UpdatePrompt />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
