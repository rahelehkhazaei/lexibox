package com.lexibox.app;

import static org.junit.Assert.*;
import java.io.ByteArrayInputStream;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public class LexiStorageTest {
    @Test public void readsCyrillicFromNativeDocumentStreamAndRejectsBrokenUtf8() throws Exception {
        String contents = "\ufeffspelling,meanings\r\nСъёмка,filming\r\n";
        assertEquals(contents, LexiStorage.readUtf8(new ByteArrayInputStream(contents.getBytes(StandardCharsets.UTF_8))));
        assertThrows(CharacterCodingException.class, () -> LexiStorage.readUtf8(new ByteArrayInputStream(new byte[]{(byte) 0xC3, 0x28})));
    }
}
