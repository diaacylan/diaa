import postcss, { type AtRule, type Rule } from 'postcss';
import isPseudo from '@csstools/postcss-is-pseudo-class';
import { transform } from 'lightningcss';
import type { Plugin } from 'vite';

/**
 * يجعل تنسيق Tailwind v4 يعمل على محرّكات WebView القديمة (Chromium 80 فما فوق).
 * بدونه تتجاهل المحرّكات الأقدم من 99 كل ما داخل ‎@layer‎ فيظهر التطبيق بلا تنسيق ويغطي البنر المحتوى.
 */
export async function toLegacyCss(css: string): Promise<string> {
  const flatten = {
    postcssPlugin: 'flatten-layers',
    Once(root: postcss.Root) {
      // الطبقات مكتوبة بترتيب أولويتها، ففكّها يحافظ على النتيجة
      const unwrap = (r: AtRule) => (r.nodes ? r.replaceWith(r.nodes) : r.remove());
      let found = true;
      while (found) {
        found = false;
        root.walkAtRules('layer', (r) => { found = true; unwrap(r); });
      }
      // القيم الابتدائية لمتغيرات Tailwind: مطلوبة حيث لا يوجد ‎@property‎
      root.walkAtRules('supports', (r) => { if (r.params.includes('margin-trim')) unwrap(r); });
      root.walkRules((r: Rule) => {
        if (r.selector.includes(':where(')) r.selector = r.selector.replace(/:where\(/g, ':is(');
        // محدِّد غير معروف واحد يُسقط القاعدة كلها في المحرّكات القديمة: نفصله
        const odd = r.selectors.filter((s) => s.includes('::file-selector-button'));
        if (odd.length && odd.length < r.selectors.length) {
          r.cloneAfter({ selectors: odd });
          r.selectors = r.selectors.filter((s) => !odd.includes(s));
        }
      });
      // خصائص منطقية مختصرة تحتاج Chromium 87. الواجهة عربية دائماً (RTL) فالبداية = اليمين
      const pairs: Record<string, [string, string]> = {
        'padding-inline': ['padding-left', 'padding-right'],
        'margin-inline': ['margin-left', 'margin-right'],
        'padding-block': ['padding-top', 'padding-bottom'],
        'margin-block': ['margin-top', 'margin-bottom'],
        'inset-inline-start': ['right', ''],
        'inset-inline-end': ['left', ''],
      };
      root.walkDecls((d) => {
        const to = pairs[d.prop];
        if (!to || (to[1] && postcss.list.space(d.value).length !== 1)) return;
        for (const prop of to) if (prop) d.cloneBefore({ prop });
        d.remove();
      });
      // لون شفاف من متغير (مثل bg-gold/15) يعتمد على color-mix، وبديله الأصلي لون معتم يخفي النص.
      // نضع بديلاً شفافاً محسوباً من ألوان المظهر الفاتح (مقبول في المظهرين لأن الشفافية عالية)
      const hex: Record<string, string> = {};
      root.walkRules(':root', (r) => r.walkDecls(/^--/, (d) => {
        const v = d.value.trim();
        if (/^#[0-9a-f]{6}$/i.test(v)) hex[d.prop] = v;
        else if (/^#[0-9a-f]{3}$/i.test(v)) hex[d.prop] = '#' + v.slice(1).replace(/./g, '$&$&');
      }));
      root.walkAtRules('supports', (a) => {
        if (!a.params.includes('color-mix')) return;
        a.walkDecls((d) => {
          const m = /color-mix\(in oklab,\s*var\((--[\w-]+)\)\s+([\d.]+)%,\s*transparent\)/.exec(d.value);
          const h = m && (hex[m[1]] || hex[m[1].replace('--color-', '--')]);
          const sel = (d.parent as Rule).selector ?? (a.parent as Rule).selector;
          if (!m || !h) return;
          const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
          const prev = a.prev();
          const host = prev?.type === 'rule' && prev.selector === sel ? prev : (a.parent as Rule);
          host.each((n) => {
            if (n.type === 'decl' && n.prop === d.prop) n.value = `rgba(${cr},${cg},${cb},${Number(m[2]) / 100})`;
          });
        });
      });
      // ‎gap‎ داخل flex يحتاج Chromium 84: بديل بالهوامش يُفعَّل فقط عند غيابه (انظر index.html)
      root.walkRules(/^\.gap-[\w\\.]+$/, (r) => {
        const gap = r.nodes.find((n) => n.type === 'decl' && n.prop === 'gap') as postcss.Declaration | undefined;
        if (!gap) return;
        const g = r.selector;
        const of = (extra: string) => ['.flex', '.inline-flex'].map((f) => `.no-flex-gap ${f}${g}${extra}>*+*`);
        root.append(postcss.rule({ selectors: of(':not(.flex-col)'), nodes: [postcss.decl({ prop: 'margin-right', value: gap.value })] }));
        // أيقونة يليها نص مباشر: النص ليس عنصراً، فالفراغ يوضع بعد الأيقونة
        root.append(postcss.rule({ selectors: of(':not(.flex-col)').map((x) => x.replace('>*+*', '>:only-child')), nodes: [postcss.decl({ prop: 'margin-left', value: gap.value })] }));
        root.append(postcss.rule({ selectors: of('.flex-col'), nodes: [postcss.decl({ prop: 'margin-top', value: gap.value })] }));
      });
    },
  };
  const out = await postcss([flatten, isPseudo({ preserve: false })]).process(css, { from: undefined });
  return transform({
    filename: 'app.css',
    code: Buffer.from(out.css),
    minify: true,
    targets: { chrome: 80 << 16 },
  }).code.toString();
}

export const legacyCss = (): Plugin => ({
  name: 'legacy-css',
  apply: 'build',
  enforce: 'post',
  async generateBundle(_o, bundle) {
    for (const f of Object.values(bundle)) {
      if (f.type === 'asset' && f.fileName.endsWith('.css')) f.source = await toLegacyCss(String(f.source));
    }
  },
});
