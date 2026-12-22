// 오류 형식 {detail, code} (contracts/api §0)
export class AppError extends Error {
  constructor(public status: number, public code: string, public detail: string, public extra: Record<string, unknown> = {}) {
    super(detail);
  }
}
export const fail = (status: number, code: string, detail: string, extra = {}) => { throw new AppError(status, code, detail, extra); };
