import { defineComponent, h } from 'vue';

// Shared inline SVG icons: no emoji, icon font, or network dependency.
// Decorative icons inherit their accessible name from the adjacent text or button.
// Renders an <aw-icon> element so the existing stylesheet selectors keep matching.
const paths: Record<string, string> = {
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 2v5m0 10v5M2 12h5m10 0h5',
  shield: 'M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6l-8-3Zm-4 9 3 3 5-6',
  chart: 'M3 3v18h18M7 16v-4m5 4V8m5 8V5',
  report: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 17v-3m4 3v-6m4 6v-2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  check: 'm5 12 4 4L19 6',
  add: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M6 18 18 6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
};

export default defineComponent({
  name: 'AwIcon',
  props: { name: { type: String, default: 'target' } },
  setup(props) {
    return () =>
      h('aw-icon', { class: 'aw-icon' }, [
        h(
          'svg',
          {
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '1.75',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true',
            focusable: 'false',
          },
          [h('path', { d: paths[props.name] ?? paths.target })],
        ),
      ]);
  },
});
