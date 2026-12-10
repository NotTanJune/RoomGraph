export type ObjectCategory =
  | "desk"
  | "bed"
  | "chair"
  | "sofa"
  | "table"
  | "bookshelf"
  | "wardrobe"
  | "lamp"
  | "plant"
  | "rug"
  | "tv"
  | "generic";

export type OpeningType = "window" | "door";
export type OpeningWall = "north" | "south" | "east" | "west";
export type OpeningHinge = "start" | "end";
export type OpeningSwing = "in" | "out";

export interface Dimensions {
  width: number;
  depth: number;
  height: number;
}

export interface Opening {
  type: OpeningType;
  wall: OpeningWall;
  offset: number;
  width: number;
  height: number;
  hinge: OpeningHinge;
  swing: OpeningSwing;
}

export interface SceneObject {
  id: string;
  label: string;
  category: ObjectCategory;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY: number;
  color: string;
  description: string;
}

export interface SceneGraph {
  roomName: string;
  dimensions: Dimensions;
  style: string;
  floorColor: string;
  wallColor: string;
  openings: Opening[];
  objects: SceneObject[];
}

export interface PhotoUpload {
  dataBase64: string;
  mimeType: string;
}

export interface Photo {
  id: number;
  url: string;
  createdAt: string;
}

export interface Room {
  id: number;
  name: string;
  scene: SceneGraph;
  photos: Photo[];
  versionCount: number;
  renderCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoomSummary {
  id: number;
  name: string;
  style: string;
  dimensions: Dimensions;
  floorColor: string;
  wallColor: string;
  objectCount: number;
  photoCount: number;
  renderCount: number;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SceneVersionSource = "analysis" | "manual" | "ai_edit" | "restore";

export interface SceneVersion {
  id: number;
  roomId: number;
  source: SceneVersionSource;
  summary: string;
  objectCount: number;
  isCurrent: boolean;
  createdAt: string;
}

export type RenderKind = "floorplan" | "photoreal";

export interface Render {
  id: number;
  roomId: number;
  kind: RenderKind;
  instruction: string | null;
  url: string;
  createdAt: string;
}

export interface AiEditResult {
  room: Room;
  summary: string;
  addedIds: string[];
  removedIds: string[];
  modifiedIds: string[];
}

export type LayoutWarningSeverity = "info" | "warning";

export interface LayoutWarning {
  severity: LayoutWarningSeverity;
  message: string;
  objectIds: string[];
}

export interface CategoryCount {
  category: ObjectCategory;
  count: number;
}

export interface StyleCount {
  style: string;
  count: number;
}

export interface RoomInsights {
  floorArea: number;
  volume: number;
  occupiedArea: number;
  occupancyPercent: number;
  freeArea: number;
  windowCount: number;
  doorCount: number;
  glazingArea: number;
  categoryCounts: CategoryCount[];
  warnings: LayoutWarning[];
}

export interface Stats {
  totalRooms: number;
  totalObjects: number;
  totalRenders: number;
  totalFloorArea: number;
  totalEdits: number;
  categoryCounts: CategoryCount[];
  styleCounts: StyleCount[];
}

export type ActivityItemType = SceneVersionSource | "render";

export interface ActivityItem {
  id: string;
  type: ActivityItemType;
  roomId: number;
  roomName: string;
  summary: string;
  imageUrl: string | null;
  createdAt: string;
}

export interface AiStatus {
  configured: boolean;
  textVisionModel: string;
  imageModel: string;
}
