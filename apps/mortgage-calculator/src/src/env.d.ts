// 组件库源码引用的静态资源与较新的 DOM 接口（与组件库 env.d.ts 一致）。
declare module '*.webp' {
  const src: string;
  export default src;
}
declare module '*.png' {
  const src: string;
  export default src;
}
declare module '*.jpg' {
  const src: string;
  export default src;
}
declare module '*.svg' {
  const src: string;
  export default src;
}
declare module '*.mp4' {
  const src: string;
  export default src;
}
declare module '*.css';

interface Element {
  moveBefore?(node: Node, child: Node | null): void;
}
