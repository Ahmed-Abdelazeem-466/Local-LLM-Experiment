package com.k2fsa.sherpa.onnx;

public class LibraryLoader {
    private static boolean loaded = false;
    public static synchronized void maybeLoad() {
        if (!loaded) {
            System.loadLibrary("sherpa-onnx-jni");
            loaded = true;
        }
    }
}
