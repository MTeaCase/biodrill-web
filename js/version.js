/**
 * 应用版本号与安卓发布直链。
 * Web 版版本号与安卓原生 APK 版本号分开维护。
 */
export const webVersion = '1.1.2';
export const apkVersion = '1.1.2';
export const appVersion = webVersion;

export const releaseRepoUrl = 'https://gitee.com/zzlltt1/bio-drill-release';
export const releaseListUrl = `${releaseRepoUrl}/releases`;
export const androidApkUrl =
  `${releaseRepoUrl}/releases/download/${apkVersion}/BioDrill-${apkVersion}-universal.apk`;
