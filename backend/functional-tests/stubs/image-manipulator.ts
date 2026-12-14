// expo-image-manipulator só roda no app (canvas na web, nativo no celular).
// Nos testes em Node, quem precisa de foto envia o arquivo direto pelo Storage.
export const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' } as const;
export const ImageManipulator = {
  manipulate() {
    throw new Error('expo-image-manipulator não roda nos testes em Node');
  },
};
