export declare function seedOf(id: string): number;
export declare function orderOf(id: string, n: number): number[];
export declare function shuffleItem<T extends { id: string; options?: string[]; correct?: number }>(item: T): T;
