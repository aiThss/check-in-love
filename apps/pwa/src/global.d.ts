/// <reference types="vite/client" />

export {};

declare global {
  interface Window {
    LoveCheckAndroid?: {
      updateWidget?: (streak: number, partnerName: string) => void;
      getFcmToken?: () => string;
      getFcmDebugInfo?: () => string;
      showLocalNotification?: (
        title: string,
        body: string,
        targetUrl: string,
        photoUrl: string | null,
        senderAvatar?: string | null,
        messageId?: string | null,
      ) => void;
      setAuthToken?: (token: string) => void;
      setAuthSession?: (accessToken: string, refreshToken: string) => void;
      setAppLock?: (enabled: boolean) => void;
      isAppLockEnabled?: () => boolean;
      signInWithGoogle?: () => void;
      getPendingShareData?: () => string;
      downloadFile?: (url: string, filename: string) => void;
      checkForUpdate?: () => void;
      openPhotoViewer?: (
        photoUrl: string,
        caption: string,
        ownerName: string,
        dateStr: string,
        fileName: string,
      ) => void;
    };
    onFcmTokenReceived?: (token: string) => void;
  }
}
