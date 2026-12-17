import sys, time
import pymupdf, numpy as np, easyocr

PDF = r"C:\Users\user\Downloads\Cambridge Reading Vocabulary A-Z.pdf"
page_no = int(sys.argv[1]) if len(sys.argv) > 1 else 30
doc = pymupdf.open(PDF)
pix = doc[page_no].get_pixmap(dpi=200)
img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3]
t = time.time()
rd = easyocr.Reader(["bn", "en"], gpu=False, verbose=False)
print("load", round(time.time() - t, 1))
t = time.time()
res = rd.readtext(img)
print("ocr", round(time.time() - t, 1), "w", pix.w)
for box, text, conf in sorted(res, key=lambda r: (round(r[0][0][1] / 20), r[0][0][0])):
    print(int(box[0][0]), int(box[0][1]), round(conf, 2), text)
