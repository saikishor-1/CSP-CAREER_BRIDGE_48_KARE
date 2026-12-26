import sys
from rembg import remove

input_path = 'client/public/logo-original.jpg'
output_path = 'client/public/logo.png'

try:
    with open(input_path, 'rb') as i:
        input_data = i.read()
    
    output_data = remove(input_data)
    
    with open(output_path, 'wb') as o:
        o.write(output_data)
        
    print("Successfully removed background!")
except Exception as e:
    print(f"Error: {e}")
