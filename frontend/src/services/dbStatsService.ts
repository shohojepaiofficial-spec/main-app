import { api } from "@/lib/api";
import { DbUsage } from "@/models";

export const getDbUsage = async (): Promise<DbUsage> => {
  const { data } = await api.get<DbUsage>("/stats/db-usage");
  return data;
};
