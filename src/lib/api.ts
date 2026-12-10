import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  AiStatus,
  PhotoUpload,
  RenderKind,
  SceneGraph,
} from "@/types/room";
import { isValidGeminiKeyFormat, useApiKeyState } from "./api-key";
import {
  aiEditRoom,
  analyzeRoom,
  createRoomRender,
  deleteRoom,
  deleteRoomRender,
  getRoom,
  getRoomInsights,
  getStats,
  listActivity,
  listRoomRenders,
  listRooms,
  listRoomVersions,
  restoreRoomVersion,
  saveRoomScene,
  updateRoomName,
} from "./storage";

export const getGetAiStatusQueryKey = () => ["ai", "status"] as const;
export const getListRoomsQueryKey = () => ["rooms"] as const;
export const getGetRoomQueryKey = (roomId: number) => ["rooms", roomId] as const;
export const getListRoomVersionsQueryKey = (roomId: number) =>
  ["rooms", roomId, "versions"] as const;
export const getGetRoomInsightsQueryKey = (roomId: number) =>
  ["rooms", roomId, "insights"] as const;
export const getListRoomRendersQueryKey = (roomId: number) =>
  ["rooms", roomId, "renders"] as const;
export const getGetStatsQueryKey = () => ["stats"] as const;
export const getListActivityQueryKey = () => ["activity"] as const;

export function useGetAiStatus(): { data: AiStatus; isLoading: false } {
  const { key, textVisionModel, imageModel } = useApiKeyState();
  return {
    isLoading: false,
    data: {
      configured: isValidGeminiKeyFormat(key),
      textVisionModel,
      imageModel,
    },
  };
}

export function useListRooms() {
  return useQuery({
    queryKey: getListRoomsQueryKey(),
    queryFn: listRooms,
  });
}

export function useGetStats() {
  return useQuery({
    queryKey: getGetStatsQueryKey(),
    queryFn: getStats,
  });
}

export function useListActivity() {
  return useQuery({
    queryKey: getListActivityQueryKey(),
    queryFn: listActivity,
  });
}

export function useGetRoom(roomId: number, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: getGetRoomQueryKey(roomId),
    queryFn: () => getRoom(roomId),
    enabled: (opts?.enabled ?? true) && Number.isInteger(roomId) && roomId > 0,
  });
}

export function useListRoomVersions(roomId: number, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: getListRoomVersionsQueryKey(roomId),
    queryFn: () => listRoomVersions(roomId),
    enabled: (opts?.enabled ?? true) && Number.isInteger(roomId) && roomId > 0,
  });
}

export function useGetRoomInsights(roomId: number, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: getGetRoomInsightsQueryKey(roomId),
    queryFn: () => getRoomInsights(roomId),
    enabled: (opts?.enabled ?? true) && Number.isInteger(roomId) && roomId > 0,
  });
}

export function useListRoomRenders(roomId: number, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: getListRoomRendersQueryKey(roomId),
    queryFn: () => listRoomRenders(roomId),
    enabled: (opts?.enabled ?? true) && Number.isInteger(roomId) && roomId > 0,
  });
}

export function useAnalyzeRoom() {
  return useMutation({
    mutationFn: ({ data }: { data: { photos: PhotoUpload[]; notes?: string } }) =>
      analyzeRoom(data),
  });
}

export function useUpdateRoom() {
  return useMutation({
    mutationFn: ({ roomId, data }: { roomId: number; data: { name: string } }) =>
      updateRoomName(roomId, data.name),
  });
}

export function useDeleteRoom() {
  return useMutation({
    mutationFn: ({ roomId }: { roomId: number }) => deleteRoom(roomId),
  });
}

export function useSaveRoomScene() {
  return useMutation({
    mutationFn: ({
      roomId,
      data,
    }: {
      roomId: number;
      data: { scene: SceneGraph; summary?: string };
    }) => saveRoomScene(roomId, data.scene, data.summary),
  });
}

export function useAiEditRoom() {
  return useMutation({
    mutationFn: ({
      roomId,
      data,
    }: {
      roomId: number;
      data: { instruction: string };
    }) => aiEditRoom(roomId, data.instruction),
  });
}

export function useRestoreRoomVersion() {
  return useMutation({
    mutationFn: ({ roomId, versionId }: { roomId: number; versionId: number }) =>
      restoreRoomVersion(roomId, versionId),
  });
}

export function useCreateRoomRender() {
  return useMutation({
    mutationFn: ({
      roomId,
      data,
    }: {
      roomId: number;
      data: { kind: RenderKind; instruction?: string };
    }) => createRoomRender(roomId, data),
  });
}

export function useDeleteRoomRender() {
  return useMutation({
    mutationFn: ({ roomId, renderId }: { roomId: number; renderId: number }) =>
      deleteRoomRender(roomId, renderId),
  });
}
