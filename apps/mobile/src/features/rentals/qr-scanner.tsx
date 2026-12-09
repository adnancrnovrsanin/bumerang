import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import { useCallback, useEffect, useRef, type JSX, type ReactNode } from 'react';
import { View } from 'react-native';

/**
 * Back-facing QR-only scanner with an atomic `useRef` lock that fires once per
 * scan and resets whenever `isActive` returns to `true`, plus an absolute overlay slot.
 */
export function QrScanner({
  isActive,
  onScanned,
  className,
  children,
}: {
  isActive: boolean;
  onScanned: (payload: string) => void;
  className?: string;
  children?: ReactNode;
}): JSX.Element {
  const lockedRef = useRef(false);

  useEffect(() => {
    if (isActive) {
      lockedRef.current = false;
    }
  }, [isActive]);

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (!isActive || lockedRef.current) {
        return;
      }
      lockedRef.current = true;
      onScanned(result.data);
    },
    [isActive, onScanned],
  );

  return (
    <View
      className={
        className ? `relative flex-1 overflow-hidden ${className}` : 'relative flex-1 overflow-hidden'
      }>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        active={isActive}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={isActive ? handleBarcodeScanned : undefined}
      />
      {children ? (
        <View pointerEvents="box-none" className="absolute inset-0">
          {children}
        </View>
      ) : null}
    </View>
  );
}
