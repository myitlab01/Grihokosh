export interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

export interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
  }) => void;
}

export interface GoogleTokenClientConfig {
  client_id: string;
  scope: string;
  hint?: string;
  include_granted_scopes?: boolean;
  callback: (response: GoogleTokenResponse) => void;
  error_callback?: (error: { type: string; message?: string }) => void;
}

export interface GooglePickerDocument {
  id: string;
  name: string;
  mimeType?: string;
  url?: string;
  sizeBytes?: number;
  lastEditedUtc?: number;
}

export interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDocument[];
}

export interface GooglePickerDocsView {
  setIncludeFolders: (include: boolean) => GooglePickerDocsView;
  setSelectFolderEnabled: (enabled: boolean) => GooglePickerDocsView;
  setMimeTypes: (mimeTypes: string) => GooglePickerDocsView;
  setQuery: (query: string) => GooglePickerDocsView;
}

export interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
  dispose?: () => void;
}

export interface GooglePickerBuilder {
  addView: (view: unknown) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setCallback: (callback: (data: GooglePickerResponse) => void) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  setLocale: (locale: string) => GooglePickerBuilder;
  build: () => GooglePickerInstance;
}

export interface GooglePickerNamespace {
  PickerBuilder: new () => GooglePickerBuilder;
  DocsView: new (viewId?: string) => GooglePickerDocsView;
  ViewId: {
    DOCS: string;
    FOLDERS: string;
  };
  Action: {
    PICKED: string;
    CANCEL: string;
    ERROR?: string;
  };
}

declare global {
  interface Window {
    gapi?: {
      load: (
        apiName: string,
        options:
          | (() => void)
          | {
              callback: () => void;
              onerror?: (error: unknown) => void;
              timeout?: number;
              ontimeout?: () => void;
            },
      ) => void;
    };
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: GoogleTokenClientConfig) => GoogleTokenClient;
          hasGrantedAllScopes: (
            tokenResponse: GoogleTokenResponse,
            firstScope: string,
            ...restScopes: string[]
          ) => boolean;
          revoke: (token: string, done?: () => void) => void;
        };
      };
      picker?: GooglePickerNamespace;
    };
  }
}

export {};
