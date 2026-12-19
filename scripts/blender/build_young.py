import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC
def main(): BC.build_stage("young", 0xFFE9A8, 0xFFF7DE, comb=0.6, wattle=0.0, tail=0.3)
if __name__ == "__main__": main()
