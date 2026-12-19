import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC
def main(): BC.build_stage("hen", 0xFDF6EC, 0xFFFFFF, comb=1.0, wattle=1.0, tail=0.7)
if __name__ == "__main__": main()
