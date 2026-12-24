// 头像裁剪：几何计算与本地图片渲染

export type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CropTransform = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

/** 裁剪框边长（pt），在所有 iPhone 屏幕宽度下都能完整显示 */
export const CROP_BOX = 296;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** 图片按 aspectFill 铺满裁剪框时的显示尺寸与比例 */
export function coverSize(imageWidth: number, imageHeight: number, box = CROP_BOX) {
  const fit = Math.max(box / Math.max(1, imageWidth), box / Math.max(1, imageHeight));
  return { fit, dispW: imageWidth * fit, dispH: imageHeight * fit };
}

/** 限制拖动范围，保证图片始终盖满裁剪框 */
export function clampOffset(
  scale: number,
  offsetX: number,
  offsetY: number,
  dispW: number,
  dispH: number,
  box = CROP_BOX
): { x: number; y: number } {
  const maxX = Math.max(0, (dispW * scale - box) / 2);
  const maxY = Math.max(0, (dispH * scale - box) / 2);
  return {
    x: clamp(offsetX, -maxX, maxX),
    y: clamp(offsetY, -maxY, maxY),
  };
}

/**
 * 由缩放与偏移反推原图上的裁剪矩形（像素坐标）。
 * 图片中心位于 (box/2 + offsetX, box/2 + offsetY)，每原始像素占 fit * scale 个 pt。
 */
export function cropRectFromTransform(
  imageWidth: number,
  imageHeight: number,
  t: CropTransform,
  box = CROP_BOX
): CropRect {
  const { fit } = coverSize(imageWidth, imageHeight, box);
  const k = fit * t.scale;
  const width = Math.min(imageWidth, box / k);
  const height = Math.min(imageHeight, box / k);
  const x = clamp(imageWidth / 2 - (box / 2 + t.offsetX) / k, 0, imageWidth - width);
  const y = clamp(imageHeight / 2 - (box / 2 + t.offsetY) / k, 0, imageHeight - height);
  return { x, y, width, height };
}

/**
 * 将选中的原图按矩形裁剪成 256×256 的圆形透明 PNG。
 * 直接输出圆形图，避免小组件端 clipShape 在部分系统版本上不生效。
 */
export function renderCroppedAvatar(
  sourcePath: string,
  rect: CropRect,
  outputSize = 256
): any {
  const image = UIImage.fromFile(sourcePath);
  if (!image) return null;

  const attempts: Array<() => any> = [
    () =>
      image.renderedIn(
        { width: outputSize, height: outputSize },
        {
          position: { x: rect.x, y: rect.y },
          size: { width: rect.width, height: rect.height },
        }
      ),
  ];

  let cropped: any = null;
  for (const attempt of attempts) {
    try {
      const result = attempt();
      if (result) {
        cropped = result;
        break;
      }
    } catch (e) {
      // 尝试下一种参数形式
    }
  }
  if (!cropped) return null;

  let circle: any = cropped;
  try {
    circle = cropped.renderedInCircle(undefined, false) ?? cropped;
  } catch (e) {
    circle = cropped;
  }
  return circle.toPNGData();
}
