/* the sim imports its stylesheet and its photograph for the side effect and the URL; without
   these two lines a type check calls both of them missing modules */
declare module '*.css';
declare module '*.webp';
