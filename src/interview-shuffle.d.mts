export declare function seedOf(id: string): number;
export declare function orderOf(id: string, n: number): number[];
export declare function shuffleCollection<T extends { id: string; options?: string[]; correct?: number }>(items: T[]): T[];
export declare function placeKey<T extends { id: string; options: string[]; correct: number }>(item: T, target: number): T;
export declare function dealTargets(items: { id: string; options?: string[] }[]): Map<string, number>;
export declare function dealOrders(items: { id: string; options?: string[] }[], salt?: number): Map<string, number[]>;
