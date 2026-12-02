declare module 'sql.js/dist/sql-wasm-browser.js' {
  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlJsDatabase;
  }
  export interface SqlJsStatement {
    bind(values?: unknown[] | Record<string, unknown>): boolean;
    step(): boolean;
    getAsObject(params?: unknown[] | Record<string, unknown>): Record<string, unknown>;
    free(): boolean;
  }
  export interface SqlJsDatabase {
    run(sql: string, params?: unknown[] | Record<string, unknown>): SqlJsDatabase;
    exec(sql: string): { columns: string[]; values: unknown[][] }[];
    prepare(sql: string, params?: unknown[] | Record<string, unknown>): SqlJsStatement;
    export(): Uint8Array;
    getRowsModified(): number;
  }
  export default function initSqlJs(config?: {
    locateFile?: (file: string, prefix: string) => string;
  }): Promise<SqlJsStatic>;
}
