export type TryOnStatus = "pending" | "success" | "failed";

export type TryOnInput = {
  personImage: Buffer;
  garmentImage: Buffer;
  garmentTitle?: string;
  consent: true;
  idempotencyKey: string;
};

export type TryOnJob = {
  id: string;
  status: TryOnStatus;
  resultUrl?: string | null;
  message?: string;
};

export interface ClothsyProvider {
  createTryOn(input: TryOnInput): Promise<TryOnJob>;
  getTryOn(id: string): Promise<TryOnJob>;
}
