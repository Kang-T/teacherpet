import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC
def main(): BC.build_stage("chick", 0xFFE352, 0xFFF5C4)
if __name__ == "__main__": main()
