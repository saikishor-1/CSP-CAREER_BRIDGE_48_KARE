import cv2
import numpy as np

img = cv2.imread('client/public/logo-original.jpg', cv2.IMREAD_UNCHANGED)
if img.shape[2] == 3:
    img = cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)

h, w = img.shape[:2]
for y in range(h):
    for x in range(w):
        b, g, r, a = img[y, x]
        if b > 170 and g > 170 and r > 170:
            if abs(int(r) - int(g)) < 15 and abs(int(g) - int(b)) < 15:
                img[y, x] = [0, 0, 0, 0]

cv2.imwrite('client/public/logo.png', img)
print("Saved to logo.png")
